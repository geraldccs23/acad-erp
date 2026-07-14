// RG7 CRM — Evolution API Bridge
// Recibe webhooks de Evolution API y los guarda en PostgreSQL
// Expone API para que el frontend envíe mensajes

const express = require('express');
const { Pool } = require('pg');
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const PORT = process.env.PORT || 3001;
const EVO_URL = process.env.EVOLUTION_API_URL?.replace(/\/+$/, '');
const EVO_KEY = process.env.EVOLUTION_API_KEY;
const CRM_KEY = process.env.CRM_API_KEY;

// --------------- PostgreSQL Pool ---------------
const pool = new Pool({
  host: process.env.PGHOST || 'localhost',
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || 'tdp_main',
  user: process.env.PGUSER || 'tdp_admin',
  password: process.env.PGPASSWORD || '',
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

// --------------- Express ---------------
const app = express();
app.use(express.json({ limit: '5mb' }));

// Optional auth for frontend API calls
function requireCrmAuth(req, res, next) {
    if (!CRM_KEY) return next();
    const h = req.headers['authorization'] || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : '';
    if (token !== CRM_KEY) return res.status(401).json({ ok: false, error: 'unauthorized' });
    next();
}

// ======================= HELPER: Extract text from Evolution message =======================
function extractMessageText(msg) {
    if (!msg) return null;
    if (msg.conversation) return msg.conversation;
    if (msg.extendedTextMessage?.text) return msg.extendedTextMessage.text;
    if (msg.imageMessage?.caption) return msg.imageMessage.caption;
    if (msg.videoMessage?.caption) return msg.videoMessage.caption;
    return null;
}

function getMessageType(msg) {
    if (!msg) return 'text';
    if (msg.conversation || msg.extendedTextMessage) return 'text';
    if (msg.imageMessage) return 'image';
    if (msg.audioMessage) return 'audio';
    if (msg.videoMessage) return 'video';
    if (msg.documentMessage) return 'document';
    if (msg.locationMessage) return 'location';
    if (msg.contactMessage) return 'contact';
    if (msg.stickerMessage) return 'sticker';
    return 'text';
}

function getMediaUrl(msg) {
    if (!msg) return null;
    if (msg.imageMessage?.url) return msg.imageMessage.url;
    if (msg.audioMessage?.url) return msg.audioMessage.url;
    if (msg.videoMessage?.url) return msg.videoMessage.url;
    if (msg.documentMessage?.url) return msg.documentMessage.url;
    return null;
}

function getMimetype(msg) {
    if (!msg) return null;
    if (msg.imageMessage?.mimetype) return msg.imageMessage.mimetype;
    if (msg.audioMessage?.mimetype) return msg.audioMessage.mimetype;
    if (msg.videoMessage?.mimetype) return msg.videoMessage.mimetype;
    if (msg.documentMessage?.mimetype) return msg.documentMessage.mimetype;
    return null;
}

function cleanJid(jid) {
    if (!jid) return null;
    return jid.replace(/@s\.whatsapp\.net$/, '').replace(/@g\.us$/, '');
}

// ======================= WEBHOOK: Evolution → PostgreSQL =======================
app.post('/webhook', async (req, res) => {
    try {
        const { event, instance, data } = req.body;

        if (!event || !instance) {
            return res.status(400).json({ ok: false, error: 'Missing event or instance' });
        }

        console.log(`[WEBHOOK] event=${event} instance=${instance}`);

        // ---- Connection update ----
        if (event === 'CONNECTION_UPDATE') {
            const state = data?.state || 'disconnected';
            await pool.query('UPDATE public.wa_instances SET connection_status = $1 WHERE instance_name = $2', [state, instance]);
            return res.json({ ok: true });
        }

        // ---- QR Code ----
        if (event === 'QRCODE_UPDATED') {
            const qr = data?.qrcode || null;
            if (qr) {
                await pool.query('UPDATE public.wa_instances SET qr_code = $1, connection_status = $2 WHERE instance_name = $3', [qr, 'connecting', instance]);
            }
            return res.json({ ok: true });
        }

        // ---- Incoming messages ----
        if (event === 'MESSAGES_UPSERT' && Array.isArray(data)) {
            for (const msgData of data) {
                const key = msgData.key;
                if (!key || key.remoteJid?.includes('@g.us')) continue;

                const remoteJid = key.remoteJid;
                const fromMe = key.fromMe || false;
                const waMessageId = key.id;
                const phoneNumber = cleanJid(remoteJid);
                const text = extractMessageText(msgData.message);
                const msgType = getMessageType(msgData.message);
                const mediaUrl = getMediaUrl(msgData.message);
                const mimetype = getMimetype(msgData.message);
                const timestamp = msgData.messageTimestamp
                    ? new Date(parseInt(msgData.messageTimestamp) * 1000).toISOString()
                    : new Date().toISOString();
                const pushName = msgData.pushName || null;

                if (!phoneNumber) continue;

                // 1. Find instance
                const instResult = await pool.query('SELECT id FROM public.wa_instances WHERE instance_name = $1 LIMIT 1', [instance]);
                const instId = instResult.rows[0]?.id || null;

                // 2. Find or create customer by phone
                let customerId = null;
                const phoneVariants = [phoneNumber, phoneNumber.replace(/^58/, '0')];
                const custResult = await pool.query(
                    'SELECT id, name FROM public.customers WHERE phone = ANY($1) LIMIT 1',
                    [phoneVariants]
                );

                if (custResult.rows.length > 0) {
                    customerId = custResult.rows[0].id;
                } else if (pushName && !fromMe) {
                    const newCust = await pool.query(
                        'INSERT INTO public.customers (id, name, phone) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING RETURNING id',
                        [phoneNumber, pushName, phoneNumber]
                    );
                    if (newCust.rows.length > 0) customerId = newCust.rows[0].id;
                    else customerId = phoneNumber;
                }

                // 3. Find or create conversation
                let convId;
                const convResult = await pool.query('SELECT id FROM public.wa_conversations WHERE remote_jid = $1 LIMIT 1', [remoteJid]);

                if (convResult.rows.length > 0) {
                    convId = convResult.rows[0].id;
                } else {
                    const newConv = await pool.query(
                        `INSERT INTO public.wa_conversations (instance_id, remote_jid, customer_id, customer_name, customer_phone, status, last_message_at, last_message_preview, unread_count)
                         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
                        [instId, remoteJid, customerId, pushName || phoneNumber, phoneNumber, 'active', timestamp, text || '[Media]', fromMe ? 0 : 1]
                    );
                    if (newConv.rows.length > 0) convId = newConv.rows[0].id;
                }

                if (!convId) continue;

                // 4. Insert message
                await pool.query(
                    `INSERT INTO public.wa_messages (conversation_id, wa_message_id, from_me, message_type, content, media_url, mimetype, timestamp)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                    [convId, waMessageId, fromMe, msgType, text, mediaUrl, mimetype, timestamp]
                );

                // 5. Update conversation metadata
                if (!fromMe) {
                    await pool.query(
                        `UPDATE public.wa_conversations SET last_message_at = $1, last_message_preview = $2, unread_count = unread_count + 1 WHERE id = $3`,
                        [timestamp, text || '[Media]', convId]
                    );
                } else {
                    await pool.query(
                        `UPDATE public.wa_conversations SET last_message_at = $1, last_message_preview = $2 WHERE id = $3`,
                        [timestamp, text || '[Media]', convId]
                    );
                }
            }
            return res.json({ ok: true });
        }

        res.json({ ok: true, ignored: event });
    } catch (err) {
        console.error('[WEBHOOK ERROR]', err);
        res.status(500).json({ ok: false, error: err.message });
    }
});

// ======================= API: Send message via Evolution =======================
app.post('/api/send', requireCrmAuth, async (req, res) => {
    try {
        const { instance, number, text, delay = 1 } = req.body;
        if (!instance || !number || !text) {
            return res.status(400).json({ ok: false, error: 'Missing instance, number, or text' });
        }

        // Call Evolution API
        const evoRes = await fetch(`${EVO_URL}/message/sendText/${instance}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', apikey: EVO_KEY },
            body: JSON.stringify({ number, text, delay, linkPreview: true })
        });

        if (!evoRes.ok) {
            const errText = await evoRes.text();
            return res.status(502).json({ ok: false, error: `Evolution API error: ${errText}` });
        }

        const evoData = await evoRes.json();

        // Save sent message to DB
        const remoteJid = `${number}@s.whatsapp.net`;
        const convResult = await pool.query('SELECT id FROM public.wa_conversations WHERE remote_jid = $1 LIMIT 1', [remoteJid]);
        const conv = convResult.rows[0];

        if (conv) {
            await pool.query(
                `INSERT INTO public.wa_messages (conversation_id, wa_message_id, from_me, message_type, content, timestamp)
                 VALUES ($1, $2, true, 'text', $3, NOW())`,
                [conv.id, evoData?.key?.id || null, text]
            );

            await pool.query(
                'UPDATE public.wa_conversations SET last_message_at = NOW(), last_message_preview = $1 WHERE id = $2',
                [text, conv.id]
            );
        }

        res.json({ ok: true, data: evoData });
    } catch (err) {
        console.error('[SEND ERROR]', err);
        res.status(500).json({ ok: false, error: err.message });
    }
});

// ======================= API: Get QR for instance =======================
app.get('/api/instances/:name/qrcode', requireCrmAuth, async (req, res) => {
    try {
        const { name } = req.params;

        const evoRes = await fetch(`${EVO_URL}/instance/connect/${name}`, {
            method: 'GET',
            headers: { apikey: EVO_KEY }
        });

        if (!evoRes.ok) {
            const errText = await evoRes.text();
            return res.status(502).json({ ok: false, error: `Evolution API error: ${errText}` });
        }

        const data = await evoRes.json();
        res.json({ ok: true, data });
    } catch (err) {
        console.error('[QR ERROR]', err);
        res.status(500).json({ ok: false, error: err.message });
    }
});

// ======================= API: List instances from Evolution =======================
app.get('/api/instances', requireCrmAuth, async (req, res) => {
    try {
        const evoRes = await fetch(`${EVO_URL}/instance/fetchInstances`, {
            method: 'GET',
            headers: { apikey: EVO_KEY }
        });

        if (!evoRes.ok) {
            return res.status(502).json({ ok: false, error: 'Failed to fetch instances from Evolution' });
        }

        const data = await evoRes.json();
        res.json({ ok: true, data });
    } catch (err) {
        console.error('[INSTANCES ERROR]', err);
        res.status(500).json({ ok: false, error: err.message });
    }
});

// ======================= API: Create instance in Evolution =======================
app.post('/api/instances/create', requireCrmAuth, async (req, res) => {
    try {
        const { instanceName, sellerId } = req.body;
        if (!instanceName) return res.status(400).json({ ok: false, error: 'Missing instanceName' });

        // Create in Evolution
        const evoRes = await fetch(`${EVO_URL}/instance/create`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', apikey: EVO_KEY },
            body: JSON.stringify({
                instanceName,
                integration: 'WHATSAPP-BAILEYS',
                qrcode: true,
                rejectCall: true,
                groupsIgnore: true,
                alwaysOnline: true,
                readMessages: false,
                readStatus: false,
                syncFullHistory: false,
                webhook: {
                    url: `${req.protocol}://${req.get('host')}/webhook`,
                    byEvents: false,
                    events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE', 'QRCODE_UPDATED']
                }
            })
        });

        if (!evoRes.ok) {
            const errText = await evoRes.text();
            return res.status(502).json({ ok: false, error: `Evolution API error: ${errText}` });
        }

        const evoData = await evoRes.json();

        // Save to local DB
        const instResult = await pool.query(
            `INSERT INTO public.wa_instances (seller_id, instance_name, phone_number, apikey, connection_status, qr_code)
             VALUES ($1, $2, '', $3, 'connecting', NULL) RETURNING *`,
            [sellerId || null, instanceName, evoData?.hash?.apikey || '']
        );

        res.json({ ok: true, data: { evolution: evoData, local: instResult.rows[0] } });
    } catch (err) {
        console.error('[CREATE INSTANCE ERROR]', err);
        res.status(500).json({ ok: false, error: err.message });
    }
});

// ======================= Health =======================
app.get('/ping', (req, res) => {
    res.json({ ok: true, service: 'rg7-crm-evolution', time: new Date().toISOString() });
});

// ======================= Start =======================
app.listen(PORT, () => {
    console.log(`[CRM Backend] Running on port ${PORT}`);
    console.log(`[CRM Backend] Evolution API: ${EVO_URL}`);
    console.log(`[CRM Backend] Webhook URL: http://<host>:${PORT}/webhook`);
});
