# TDP ERP Core Architecture

## Principio principal

El Core nunca debe conocer al cliente.  
El cliente conoce al Core.

## Capas

1. Core protegido
2. Configuración del cliente
3. Extensiones del cliente

## Objetivo

TDP ERP Core es el núcleo reutilizable para construir implementaciones ERP de Taller de Píxeles.

Cada cliente debe modificar únicamente su configuración, módulos y extensiones, sin alterar el núcleo protegido.
