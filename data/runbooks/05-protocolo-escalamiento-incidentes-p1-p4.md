# Runbook 05: Protocolo de Escalamiento de Incidentes TI (P1–P4)

**Categoría:** Mesa de Ayuda / Gobernanza ITIL  
**Nivel de Soporte:** N1 / N2 / N3  
**Última actualización:** 2026-11  

## 1. Matriz de Severidad y SLA

| Severidad | Impacto en el Negocio | Tiempo de Respuesta | Actualizaciones | Escalamiento Automático |
| :--- | :--- | :--- | :--- | :--- |
| **P1 - Crítico** | Caída total de producción, pagos o red corporativa. | <= 15 min | Cada 30 min | Inmediato a Guardia SRE / Gerencia TI |
| **P2 - Alto** | Degradación severa o falla en servicio clave con workaround parcial. | <= 30 min | Cada 1 hora | A los 45 min sin mitigación a N2/N3 |
| **P3 - Medio** | Incidente aislado de un usuario o servicio no crítico. | <= 4 horas | Cada 24 horas | A las 8 horas hábiles a N2 |
| **P4 - Bajo** | Consulta general, solicitud de acceso estándar o mejora menor. | <= 24 horas | Al cierre | No requiere escalamiento de urgencia |

## 2. Checklist Obligatorio Antes de Escalar a N2 / N3
Todo ticket escalado debe incluir obligatoriamente:
1. **Resumen del síntoma** y hora exacta de inicio (con zona horaria).
2. **Alcance confirmado**: cuántos usuarios, sedes o servidores están afectados.
3. **Evidencia técnica recolectada**:
   - Capturas de error o códigos HTTP (`502`, `504`, `403`).
   - Comandos ejecutados y su salida (`systemctl status`, `mtr`, `df -h`, `journalctl`).
4. **Cambios recientes**: despliegues, parches o modificaciones de firewall en las últimas 24 horas.

## 3. Flujo de Comunicación en Incidentes P1 / P2
1. **Abrir canal de incidente**: crear hilo en `#incidentes-activos` con formato `[P1] <Servicio> - <Síntoma>`.
2. **Designar Incident Commander (IC)**: el primer ingeniero N2/SRE que toma el caso coordina las acciones y evita duplicidad de cambios.
3. **Comunicar estado a stakeholders**: publicar mensaje inicial en canal de estado indicando impacto conocido y próxima hora de actualización.
4. **Cierre y Post-Mortem**: dentro de las 48 horas posteriores a resolver un P1, documentar causa raíz (5 Whys), línea de tiempo y acciones preventivas (sin culpabilizar personas).
