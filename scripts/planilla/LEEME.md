# Menú «Trampil» de la planilla de contingencia

`Codigo.gs` y `Ventana.html` convierten la planilla de respaldo en un sistema que se usa con listas y botones, sin recordar códigos.

## Qué hace

- **Menú Trampil** (aparece al abrir la planilla): Nuevo trabajo, Cambiar estado, Registrar pago o devolución, Marcar ítems hechos, Quién soy, Ir al Panel, Ir a la Ficha y Ayuda.
- **Nuevo trabajo** y **Registrar pago o devolución** llevan directamente a las pestañas correspondientes. El panel y los dos formularios se desplazan completos.
- **Panel** permite elegir Día o Noche en M2. El tema es común a las tres pestañas y a todo el equipo. Los respaldos conservan la selección y los campos en edición.
- **Ficha** muestra el responsable y las acciones disponibles. Marca la casilla junto a la acción para guardarla. Se desmarca sola al terminar. En «Monto» elige 50 %, Todo o Personalizado. Escribe el importe personalizado en «Otro monto», encima del número de operación. Este valor tiene prioridad sobre los atajos. «Se registrará» muestra el monto antes de guardar. El aviso junto a «Cambiar estado» calcula lo que faltaría para cubrir el adelanto.
- **Registrar trabajo** usa el mismo bloque de pago que la Ficha. El estado Confirmado activa el adelanto sobre el total del trabajo. La casilla junto al importe limpia el atajo y el monto personalizado. Marca «Guardar trabajo» una sola vez para guardar ambos. Una cotización se guarda sin adelanto.
- **Solo se ven Panel, Ficha y Registrar trabajo**: las hojas donde se anota quedan ocultas (el respaldo las vuelve a ocultar). «Cómo usar» está en Trampil → Ayuda.
- **Mismas reglas que la app**: confirmar exige el 50 % pagado; Terminado exige todos los ítems hechos y algún pago; Finalizar exige saldo cero; una devolución no supera lo pagado; solo se ofrecen los pasos válidos desde el estado actual.
- Todo se escribe como filas nuevas en las pestañas que la app importa (Clientes nuevos, Trabajos nuevos, Ítems, Cambios de estado, Ítems hechos, Pagos). Al volver el sistema, **Datos → Importar** lo carga.

## Instalación (una sola vez, en la planilla real)

1. Abre la planilla de contingencia en Google Sheets.
2. **Extensiones → Apps Script**.
3. En `Código.gs`, borra lo que haya y pega todo `Codigo.gs`.
4. **+ → HTML**, llámalo `Ventana` (sin «.html») y pega todo `Ventana.html`.
5. Guarda (Ctrl + S) y vuelve a cargar la planilla: aparece el menú **Trampil**.

El respaldo de la app actualiza el mismo archivo (no lo reemplaza), así que el script se conserva entre respaldos.

Si actualizas una hoja con el antiguo adelanto en H11:H14, guarda primero la nueva versión de `Codigo.gs`. Es compatible con el botón anterior. El siguiente respaldo llevará el borrador a las mismas celdas de pago que usa la Ficha y habilitará los botones en J14 y G18.

## Permisos

- La **Ficha** (casillas y botones) funciona sin pedir permiso a nadie.
- Las **ventanas del menú** piden autorización la primera vez que cada persona las usa: «ver y editar solo esta hoja de cálculo» (`@OnlyCurrentDoc`). Cada persona la acepta desde su cuenta; Google avisa que la app no está verificada porque el script es propio de la planilla: **Configuración avanzada → Ir a … (no seguro) → Permitir**.

## Límites conocidos

- La Ficha y Registrar trabajo son compartidas. Solo una persona a la vez debe completar cada formulario.
- Desmarcar un ítem hecho o anular un pago se hace en la app cuando vuelva.
- El motivo de una anulación queda en la columna «Motivo», que la importación no lee.
- La hora de la planilla es la de Lima (la app la fija en cada respaldo).
