# Decisiones de Arquitectura (ADR)

## ADR-001: Eliminación de Supabase

**Estado:** Aprobado

**Contexto:**
TDP ERP Core inició con Supabase como backend-as-a-service. La experiencia ha mostrado que la dependencia de un servicio externo limita el control sobre la infraestructura, introduce restricciones en el modelo de datos y genera acoplamiento con un proveedor específico. Se decide migrar a una arquitectura completamente autogestionada.

**Decisión:**
Supabase queda deprecado en TDP ERP Core.
- No se permite agregar nuevo código con `@supabase/supabase-js`.
- No se permite usar Supabase Auth, Storage, Realtime ni Edge Functions en desarrollo nuevo.

**Arquitectura objetivo:**
React → Domain Services → apiClient → Backend Node → PostgREST → PostgreSQL

**Infraestructura oficial:**
- PostgreSQL propio
- PostgREST
- Backend Node/Express
- Redis
- MinIO

**Nota:**
El código heredado con Supabase será migrado progresivamente por módulo. No debe eliminarse de golpe hasta que cada módulo tenga reemplazo funcional.
