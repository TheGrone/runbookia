# Runbook 03: Resolución de Disco Lleno (100% Disk Usage) e Inodos Agotados

**Categoría:** Linux / Almacenamiento  
**Nivel de Soporte:** N1 / N2  
**Última actualización:** 2026-11  

## 1. Síntomas Comunes
- Errores `No space left on device` al escribir logs, subir archivos o ejecutar consultas en base de datos.
- El sistema de monitoreo alerta uso de `/` o `/var` por encima del 90%.
- Caso crítico: `df -h` muestra espacio libre disponible, pero la aplicación sigue fallando con `No space left on device` (inodos agotados).

## 2. Diagnóstico Rápido

### Paso 1: Verificar espacio en disco e inodos
```bash
df -hT
df -ih
```
- Si `Use%` en `df -hT` es `100%`: hay saturación de bloques.
- Si `IUse%` en `df -ih` es `100%`: hay millones de archivos pequeños agotando inodos (común en `/var/spool`, sesiones PHP o cachés).

### Paso 2: Localizar directorios más pesados
```bash
sudo du -xhd 1 /var | sort -hr | head -n 15
sudo find /var/log -type f -size +100M -exec ls -lh {} +
```

### Paso 3: Detectar archivos borrados que siguen abiertos por un proceso
Cuando `df -h` marca 100% pero `du -sh` suma mucho menos, un proceso mantiene abierto un archivo eliminado:
```bash
sudo lsof +L1 | grep deleted
```

## 3. Procedimiento de Limpieza Segura

1. **Limpiar logs antiguos de systemd journal** (manteniendo últimos 7 días o 500 MB):
   ```bash
   sudo journalctl --disk-usage
   sudo journalctl --vacuum-time=7d --vacuum-size=500M
   ```
2. **Truncar un log activo SIN borrarlo** (evita romper el descriptor de archivo del servicio):
   ```bash
   sudo truncate -s 0 /var/log/<app>/error.log
   ```
   > Nunca usar `rm` sobre un log activo sin reiniciar o enviar `USR1` al servicio.
3. **Liberar archivos `(deleted)` detectados con `lsof +L1`:**
   Reiniciar de forma controlada el servicio dueño del PID:
   ```bash
   sudo systemctl reload-or-restart <servicio>
   ```
4. **Limpiar caché de paquetes y contenedores Docker huérfanos** (si aplica):
   ```bash
   sudo apt-get clean
   docker system df
   docker image prune -f
   ```

## 4. Verificación Post-Limpieza
Confirmar que el uso bajó por debajo del 80% y que la aplicación volvió a escribir correctamente:
```bash
df -hT && df -ih
```
