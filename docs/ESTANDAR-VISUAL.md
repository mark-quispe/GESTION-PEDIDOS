# Estándar visual e interacción de la app de gestión

Referencia: Inicio y Trabajos. Valores revisados el 30 de noviembre de 2026.

Estado: diseño de las ventanas Registrar pago y Nuevo trabajo aprobado por el usuario. Usar sus valores finales al adaptar nuevas ventanas y conservar las excepciones por tema documentadas aquí.

Usar este documento como instrucciones reutilizables para adaptar una pestaña a la vez. Es una guía del proyecto en Markdown; no instala una skill personal ni cambia automáticamente las otras pestañas.

## Criterios generales actualizados — 2 de diciembre de 2026

Estas reglas prevalecen sobre las referencias anteriores que proponen azul o morado como acento general. Aplicarlas al adaptar cada vista solicitada; esta actualización del documento no modifica automáticamente las pantallas existentes. Conservar los colores semánticos de estados cuando comunican información.

- **Interfaz neutra, datos distinguibles:** usar grises oscuros en superficies y controles del modo oscuro, con equivalentes neutros adecuados al modo claro. Evitar azul y morado como acentos generales. Los gráficos sí pueden usar colores diferenciados.
- **Paleta propuesta para gráficas:** marfil `#e6e6e6`, mostaza `#e5b84b`, jade `#4bbcab`, rosa seco `#dc869c`, cobre `#e59857` y oliva `#8d9d73`. Complementar con tramas y separadores para distinguir las series sin depender solo del color. Ajustar su contraste al tema; la paleta es una propuesta, no una obligación de usar todos los tonos.
- **Encabezados compactos:** mostrar título y periodo. Mover explicaciones, autores y avisos extensos a «Acerca del proyecto», disponible por hover y clic, y accesible con teclado.
- **Desplegables personalizados:** panel flotante con superficie del tema, sombra, opción activa y navegación por teclado. Evitar la selección azul del menú nativo.
- **Ventanas flotantes:** desenfocar el fondo con oscurecimiento moderado. Mantener nítida la ventana.
- **Interacción consistente:** aplicar crecimiento, sombra y atenuación también a filas de tablas e historiales. Reservar espacio para evitar recortes y mantener la espera de `60ms`. Conservar las excepciones de estabilidad al editar y el respeto al movimiento reducido.
- **Resaltados adaptados al tema:** no reutilizar colores de botones para iluminar columnas. Ajustar juntos fondo y texto para evitar destellos blancos.
- **Ampliación real:** al ampliar una ventana, recalcular gráficos y contenido para ocupar su nuevo ancho; al cerrar, recuperar el tamaño de la tarjeta.
- **Fidelidad al boceto:** comprobar composición, proporciones y alineación en el ancho real antes de presentar una implementación como terminada. Si no se comprobó visualmente, indicar esa limitación.

## Índice

1. Método de aplicación
2. Casillas y sombras
3. Colores
4. Tamaños y texto
5. Interacción con el mouse
6. Distribución del espacio
7. Desplegables y calendario
8. Acción Por tomar
9. Particularidades de Inicio
10. Verificación
11. Aplicaciones: Registrar pago y Nuevo trabajo
12. Criterios compartidos y zonas de adjuntar archivos
13. Buscadores flotantes aprobados
14. Prueba de revelado progresivo
15. Organización e interacciones finales de Nuevo trabajo
16. Ventanas y pestañas de estadísticas
17. Información explicativa en tablas compactas

## 1. Método de aplicación

- Tomar Trabajos como referencia principal para nuevas adaptaciones.
- Conservar la lógica, los permisos y los datos de cada pestaña.
- Adaptar solo la pestaña solicitada; evitar una migración global incidental.
- Leer `AGENTS.md` y la documentación local pertinente de Next.js antes de modificar código.
- Revisar los componentes y estilos actuales antes de copiar reglas.
- Reutilizar variables y clases compartidas cuando se extraigan; evitar duplicar valores por cada nueva pestaña.
- Diferenciar un cambio de referencia aprobado de una excepción local. Actualizar esta guía cuando se acuerde un nuevo valor.
- Mantener estable un formulario mientras se escribe. Aplicar la redistribución según la función de cada casilla, sin imponer aumentos a todos sus controles.

## 2. Casillas y sombras

| Propiedad                     | Valor                       |
| ----------------------------- | --------------------------- |
| Fondo general claro           | `#f4f5f7`                   |
| Cuadrícula de fondo clara     | `#eceef1`                   |
| Fondo de casilla claro        | `#ffffff`                   |
| Superficie translúcida clara  | `rgba(255, 255, 255, 0.8)`  |
| Fondo de casilla oscuro       | `#171718`                   |
| Radio de casillas principales | `16px`                      |
| Grosor del borde              | `1px`                       |
| Borde de casilla oscuro       | `rgba(255, 255, 255, 0.08)` |
| Separadores oscuros           | `rgba(255, 255, 255, 0.07)` |

### Sombra clara común: Inicio y Trabajos

Copiar todas las capas juntas. Mantener blanco el fondo de la casilla.

```css
box-shadow:
  0 2px 4px rgba(16, 24, 40, 0.06),
  0 6px 16px rgba(16, 24, 40, 0.09),
  0 14px 30px rgba(16, 24, 40, 0.06);
```

### Sombra oscura común

```css
box-shadow:
  inset 0 1px 0 rgba(255, 255, 255, 0.05),
  0 1px 2px rgba(0, 0, 0, 0.6),
  0 8px 20px rgba(0, 0, 0, 0.55),
  0 22px 48px rgba(0, 0, 0, 0.45);
```

En Trabajos se aplica a los grupos, paneles laterales y tarjetas KPI. En Inicio, a las superficies `.bg-surface`. No aplicar estas sombras indiscriminadamente a etiquetas e inputs.

## 3. Colores

### Paleta clara de referencia: Trabajos

| Variable                            | Valor                 |
| ----------------------------------- | --------------------- |
| `--hover`                           | `#edf1f7`             |
| `--line`                            | `#e2e7ef`             |
| `--border`                          | `#d8dee8`             |
| `--border-strong`                   | `#b4bfce`             |
| `--fg`                              | `#111418`             |
| `--fg-2`                            | `#303946`             |
| `--muted`                           | `#566174`             |
| `--faint`                           | `#748094`             |
| `--bar`                             | `#d6d9de`             |
| `--danger`                          | `#dc2626`             |
| `--warning`                         | `#a87800`             |
| `--success`                         | `#16803d`             |
| `--info`                            | `#1463d6`             |
| `--danger-soft` / `--danger-line`   | `#ffded8` / `#ed7770` |
| `--warning-soft` / `--warning-line` | `#fff3a3` / `#e0bd18` |
| `--success-soft` / `--success-line` | `#dcf4e4` / `#80c99a` |
| `--info-soft` / `--info-line`       | `#e0edff` / `#8ab5f0` |

### Excepciones exactas para prioridades e indicadores claros

| Elemento                  | Fondo         | Texto e ícono  |
| ------------------------- | ------------- | -------------- |
| Urgente                   | `#ffdfdc`     | `#ef2428`      |
| Alta                      | `#fff09a`     | `#795b00`      |
| Normal                    | `var(--line)` | `var(--fg-2)`  |
| Indicador amarillo sólido | `#e5b800`     | No corresponde |

Estas prioridades sustituyen el resultado de las clases `bg-danger/20` y `bg-warning/20` en modo claro. No volver a rojo sólido ni amarillo saturado como fondo completo de etiqueta.

Usar rojo para atraso/urgencia, amarillo para atención/por tomar, verde para completado/pagado y azul para actividad/revisión. Acompañar el color con texto o ícono. Los números de Atrasados, Por tomar y Terminados deben heredar su color semántico.

### Colores oscuros heredados del tema

| Alerta    | Atención  | Completado | Información |
| --------- | --------- | ---------- | ----------- |
| `#f85149` | `#d29922` | `#3fb950`  | `#58a6ff`   |

### Diferencias actuales de Inicio

La sombra está unificada; la paleta completa aún no. Inicio conserva `--hover: #f3f4f6`, `--line: #eceef1`, `--border: #e4e6ea`, `--border-strong: #cfd3da`, `--fg-2: #3b4048`, `--muted: #6b7280` y `--faint: #9aa0a8`. Sus colores semánticos claros heredados son rojo `#cf222e`, amarillo `#9a6700`, verde `#1a7f37` y azul `#0969da`. No afirmar que ya tiene toda la paleta de Trabajos.

## 4. Tamaños y texto

Referencias actuales de Trabajos; adaptar las columnas al contenido sin recortarlo.

| Elemento                           | Valores                                             |
| ---------------------------------- | --------------------------------------------------- |
| Separación general                 | `20px` (`gap-5`)                                    |
| Separación de la columna principal | `16px` (`gap-4`)                                    |
| Título de página                   | `30px`, peso `600`, tracking `-0.025em`             |
| Título de grupo                    | `18px`, peso `600`                                  |
| Título de panel lateral            | `16px`, peso `500`                                  |
| Texto principal del ítem           | `15px`, peso `500`                                  |
| Detalles secundarios               | `13px`                                              |
| Números KPI de Trabajos            | `22px`, peso `500`, `tabular-nums`                  |
| Números KPI de Inicio              | `26px`, peso `600`, `tabular-nums`                  |
| Indicador de estado de la fila     | Ícono de `16px`, trazo `1.8`                        |
| Etiqueta de estado                 | Alto `28px`, texto `13px`, radio completo           |
| LISTO PARA ENVIAR                  | `10px`, peso `600`, `tracking-wide`, `text-warning` |

Mostrar «LISTO PARA ENVIAR» debajo del estado Terminado. Usar íconos de estado con explicación al pasar el mouse: alerta, persona, reloj, revisión, check y bandera según corresponda.

## 5. Interacción con el mouse

### Activación estable

- Esperar **60 ms** antes de transferir la prioridad visual.
- Conservar la prioridad anterior durante la espera y cancelar el cambio si el candidato cambia.
- En Trabajos, usar `data-hover-priority` para las animaciones coordinadas; evitar mezclarlo con `:hover` inmediato para el mismo cambio de tamaño.
- Mantener foco visible y acceso por clic/teclado.
- Inicio todavía usa `:hover` directo; los 60 ms no están migrados allí.

### Escalas y transiciones de Trabajos

Curva principal: `cubic-bezier(0.32, 0.72, 0, 1)`.
Curva global `--ease-out`: `cubic-bezier(0.23, 1, 0.32, 1)`.

| Elemento                             | Estado activo                                                             | Transición                                    |
| ------------------------------------ | ------------------------------------------------------------------------- | --------------------------------------------- |
| Botón o acceso genérico              | Escala `1.06`; margen horizontal `5px`, vertical `3px`                    | Escala y margen `260ms`                       |
| Buscador de Trabajos                 | `flex-grow: 2.5`; escala `1.025`; margen vertical `4px`                   | Flex `320ms`; escala/margen `260ms`           |
| Grupo principal                      | Escala `1.025`; margen vertical `12px`; `z-index: 3`                      | Escala `240ms`; margen `280ms`                |
| Grupos vecinos                       | Escala `0.97`                                                             | Igual a sus casillas                          |
| Panel lateral activo                 | Escala `1.035`; margen vertical `12px`; padding `20px 24px`; `z-index: 4` | Escala `320ms`; margen/padding `360ms`        |
| Paneles laterales vecinos            | Escala `0.97`                                                             | Igual a sus casillas                          |
| Grupos cuando se prioriza el lateral | Escala `0.98`                                                             | Igual a sus casillas                          |
| Ítem principal o lateral             | Escala `1.12`; margen vertical `4px`; radio `12px`; `z-index: 2`          | Escala/opacidad/margen `220ms`; fondo `150ms` |
| Otros ítems del mismo listado        | Opacidad `0.25`                                                           | `220ms`                                       |
| Tarjeta KPI activa                   | `flex-grow: 1.7`, base `flex: 1 1 0`                                      | `320ms`                                       |
| Opción de prioridad activa           | `flex-grow: 1.5`; escala `1.025`                                          | Flex `320ms`; escala `260ms`                  |

Sombra del ítem principal: `0 10px 28px rgb(0 0 0 / 18%)`.
Sombra del ítem lateral: `0 8px 24px rgb(0 0 0 / 18%)`.
Reserva interior del listado principal activo: `padding: 8px 6%`, transición de padding `260ms`.

Aplicar efectos de crecimiento de Trabajos bajo `(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)`. No depender de hover en pantallas táctiles. Con movimiento reducido, conservar las acciones y estados sin pulso ni desplazamientos animados.

## 6. Distribución del espacio

No agrandar solo el fondo: permitir que contenido, listas y controles aprovechen el espacio adicional. Evitar desplazar formularios durante la escritura.

Ancho de columna lateral de Trabajos; la principal usa `minmax(0, 1fr)`:

| Pantalla       | Reposo  | Grupo principal activo | Panel lateral activo | Calendario activo |
| -------------- | ------- | ---------------------- | -------------------- | ----------------- |
| `1280–1535px`  | `310px` | `270px`                | `350px`              | `430px`           |
| Desde `1536px` | `350px` | `300px`                | `400px`              | `480px`           |

Animar `grid-template-columns` durante `360ms` con la curva principal. Mantener `min-width: 0` en columnas e ítems flexibles. No copiar estos anchos a una pestaña sin columna lateral.

## 7. Desplegables y calendario

### Grupos Atrasados y Próximos

- Abrir al entrar el mouse; conservar clic para interacción manual.
- Esperar `500ms` al salir antes de contraer; cancelar la espera al regresar.
- Animar `grid-template-rows: 1fr` a `0fr` durante `450ms ease-in-out`.
- Sincronizar `visibility` con `450ms`; usar `inert` en el contenido contraído.
- Desactivar esa transición con `prefers-reduced-motion: reduce`.
- Finalizados y cancelados usa el desplegable por clic.

### Calendario mensual lateral

- Semana de lunes a domingo, fechas y horarios interpretados en Lima.
- Navegación por meses y botón Hoy.
- Marcar días con entregas; usar rojo si contienen atrasos.
- Seleccionar un día abre sus entregas. Repetir clic en ese día alterna apertura/cierre. Cambiar de día abre su lista.
- Mostrar título, código, cliente y hora; mantener enlaces al trabajo.
- Casilla activa: escala `1.035` y ancho según la tabla anterior.
- Lista: `max-height: 240px`, scroll vertical, reserva `8px 6%`.
- Entrega activa: escala `1.2`, margen vertical `10px`, padding horizontal `10px`, `z-index: 5`.
- Con una entrega priorizada: liberar `overflow` en su cadena de contenedores y quitar el máximo de altura del listado, como en la implementación actual. Al contraer, restaurar el recorte necesario para la transición.
- Evitar barras horizontales y títulos u horas cortados por la escala.

## 8. Acción Por tomar

En Trabajos, convertir el texto y el ícono de persona en la acción; no añadir un segundo botón Tomar. Detener la navegación de la fila al hacer clic en esta acción. Respetar permisos y deshabilitar mientras se procesa.

Activar el pulso al priorizar la fila completa, y también al enfocar la acción con teclado.

### Pulso

Duración `1400ms`, `ease-in-out`, repetición infinita:

| Momento             | Escala | Brillo                                                                 |
| ------------------- | ------ | ---------------------------------------------------------------------- |
| `0%`, `65%`, `100%` | `1`    | Color de reposo; sin sombra de texto; `drop-shadow(0 0 0 transparent)` |
| `15%`               | `1.09` | Color de pulso y halo neón                                             |

Valores claros:

```css
--take-glow: #ffad24;
--take-pulse-color: #e79308;
--take-rest-color: #d88a0a;
--take-brightness: 1;
--take-glow-near: 65%;
--take-glow-far: 32%;
--take-text-glow: 0 0 7px rgb(255 173 36 / 48%);
```

Aplicar en el pico:

```css
filter: brightness(var(--take-brightness, 1.3))
  drop-shadow(0 0 5px color-mix(in srgb,
    var(--take-glow, var(--warning)) var(--take-glow-near, 80%), transparent))
  drop-shadow(0 0 12px color-mix(in srgb,
    var(--take-glow, var(--warning)) var(--take-glow-far, 45%), transparent));
text-shadow: var(--take-text-glow, none);
```

En oscuro, usar los valores de respaldo: color `var(--warning)`, brillo `1.3`, halos `80%` y `45%`, sin sombra de texto adicional. No aumentar el brillo claro por encima de `1`: el texto se sobreexpone.

### Confirmación y salida

Solo animar Tomado tras una respuesta correcta. Mostrar verde y el ícono check. Si falla, mostrar el error sin simular éxito.

- Confirmación: `360ms ease-out both`.
- Escalas: `0%: 1`, `45%: 0.82`, `75%: 1.04`, `100%: 1`.
- Salida: `1640ms linear`, espera `360ms`, `forwards`.
- Posiciones en Trabajos: `0% y 15%: 0px`, `60%: 32px`, `100%: 60px` hacia la derecha.
- Opacidad: `1` hasta el `60%`, `0` al `100%`.
- Duración total antes de navegar: `2000ms`.
- Reducir distancia sin acelerar duración cuando se solicite un recorrido menor.

## 9. Particularidades actuales de Inicio

No confundir estos valores con los de Trabajos:

| Elemento                                      | Valores                                                                               |
| --------------------------------------------- | ------------------------------------------------------------------------------------- |
| KPI activo                                    | `flex-grow: 1.7`, base `flex: 1 1 0`, transición `320ms`                              |
| Panel de columna derecha                      | `flex-grow: 1.5`, transición `320ms`                                                  |
| Buscador                                      | Base `360px`; activo o enfocado `460px`; transición `320ms`                           |
| Botones superiores                            | Escala `1.08`; transición `240ms`                                                     |
| Ítems                                         | Escala `1.12`; radio `12px`; transición `220ms`; vecinos opacidad `0.25`              |
| Agenda base                                   | Máximo `420px`                                                                        |
| Agenda cuando se priorizan paneles inferiores | Máximo `260px`                                                                        |
| Agenda activa                                 | Mínimo `520px`, máximo `560px`; transición `320ms`                                    |
| Botones de día                                | `flex: 1 0 40px` para aprovechar la altura                                            |
| Lista de agenda base / activa                 | Máximo `260px` / `420px`                                                              |
| Filas de agenda activa                        | Padding vertical `14px`; separación `14px`                                            |
| Aparición de Tomar                            | Slot de `0` a `120px`, margen derecho de `0` a `12px`, `220ms`; opacidad `180ms`      |
| Pulso de Tomar                                | `1400ms ease-in-out infinite`, escala de `1` a `1.07` al `50%`                        |
| Salida de Tomado                              | Mismos tiempos de confirmación y salida; recorrido `138px` al `60%`, `260px` al final |

Inicio mantiene su botón Tomar y su recorrido largo; Trabajos usa Por tomar y el recorrido de 60px. Si se pide unificarlos, hacerlo expresamente y actualizar esta tabla.

## 10. Verificación al adaptar cada pestaña

1. Comprobar modo claro y oscuro, reposo y prioridad del mouse.
2. Confirmar sombra de casilla, radio de 16px y colores semánticos.
3. Revisar los bordes entre ítems: la prioridad no debe alternar rápidamente.
4. Confirmar que contenido y casilla aprovechan juntos la expansión.
5. Revisar textos, horas, íconos y scroll: evitar recortes y barras horizontales accidentales.
6. Probar selección, despliegue, cierre y navegación con clic y teclado.
7. Revisar móvil y preferencia de movimiento reducido.
8. Ejecutar ESLint sobre archivos de código modificados y TypeScript cuando corresponda.
9. Informar qué pestaña se adaptó y qué excepciones conserva. No afirmar una migración global sin realizarla.

Fuentes de implementación: `src/components/jobs/jobs-skin.css`, `src/components/jobs/jobs-board.tsx`, `src/components/jobs/delivery-calendar.tsx`, `src/components/jobs/bits.tsx`, `src/components/home/home-skin.css`, `src/components/home/home-board.tsx` y `src/app/globals.css`.

## Aplicación: ventana Registrar pago

Adaptada con `src/components/jobs/payment-skin.css`, limitada a `.payment-skin` para funcionar también desde un portal y conservar el aspecto de Devolución.

- Paleta clara de Trabajos y sombras comunes claras/oscuras en casillas interiores; radio `16px`.
- Ventana: máximo `1120px`, ancho `calc(100vw - 24px)`, altura máxima `calc(100dvh - 24px)`.
- Sombra de la ventana clara: `0 24px 72px rgba(16,24,40,0.2), 0 8px 24px rgba(16,24,40,0.1)`; distinta de la sombra de sus casillas.
- Cuerpo: separación `20px`, columna de resumen de `310px` desde `768px`; apilado por debajo.
- Importe editable: `22px`, peso `600`, alto de control `48px`.
- Total y pagado: `20px`, peso `600`; pendiente: `22px`, peso `600`.
- Método seleccionado y previsión del saldo: fondo `--info-soft`, borde `--info-line`.
- Medios de pago: desde `1280px`, con mouse y movimiento habilitado, usar fila flexible sin salto. Base `flex: 1 1 auto`; elegido `flex-grow: 2`; durante hover, priorizar el botón señalado con `flex-grow: 2.5` y devolver los otros a `1`. Transición de flex `320ms` con curva principal y espera de `60ms`. Al retirar el mouse, el elegido recupera su expansión. Conservar filas adaptables en pantallas menores.
- Fecha de pago: usar el componente `DatePicker` de la app, con `max` igual a hoy en Lima. Panel de `min(320px, calc(100vw - 80px))`, padding y radio de `16px`, sombra de casilla del tema. Día elegido azul con `--info-soft`, `--info` y borde interior `--info-line`; días futuros deshabilitados. Cerrar al elegir, al pulsar Escape o al hacer clic fuera. No usar el calendario nativo del navegador en esta ventana.
- Foco de campos: borde `--info`, halo de `3px` con ese color al `14%`; transición `150ms`.
- Casillas al señalar/enfocar: borde `--border-strong`; transición `220ms` con espera de `60ms`. Esta espera es CSS y no el mecanismo de transferencia de prioridad de Trabajos.
- Casillas y previsión del saldo: escala visual `1.015`, transición `260ms cubic-bezier(0.32, 0.72, 0, 1)` con espera de `60ms`, `z-index: 2`. Mantener la escala mientras la casilla tiene foco para evitar cambios al retirar el mouse durante la escritura. No redistribuir el formulario ni cambiar márgenes. La casilla con resultados de búsqueda abiertos usa `z-index: 3`.
- En móvil de hasta `639px`: padding del cuerpo `12px`, separación `16px`, cabecera y pie con padding horizontal `16px`.
- Desactivar animaciones y transiciones dentro de esta ventana con movimiento reducido.
- Resultados del buscador de trabajos: escala `1.08`, radio `10px`, sombra `0 8px 24px rgb(0 0 0 / 18%)`, `z-index: 2`; transición `220ms` con espera de `60ms`. Activar por hover o foco visible. Atenuar los demás resultados a `0.25` y reservar `12px 4.5%` dentro de la lista para evitar recortes.

## Criterios reutilizables aprendidos al adaptar Registrar pago

- **Casillas con campos:** permitir aumento visual moderado (`1.015`), sin modificar márgenes ni redistribuir columnas al señalar. Conservar el aumento con `:focus-within` para que el campo permanezca estable al escribir. La previsión del saldo solo aumenta con hover.
- **Opciones de selección:** ceder espacio al botón señalado y devolver la expansión al seleccionado cuando se retire el mouse. Mantener el color de selección aunque se señale otra opción; el hover no cambia el valor elegido. Usar los factores `1`, `2` y `2.5` documentados para medios de pago como referencia.
- **Calendarios en formularios:** reutilizar `DatePicker`, adaptar su paleta al tema y configurar límites por campo. El máximo de hoy pertenece a Fecha de pago; no aplicarlo a fechas de entrega futuras.
- **Capas desplegables:** elevar la casilla mientras su calendario esté abierto (`z-index: 4` en Registrar pago); mantener visible el panel frente a casillas vecinas y comprobar el recorte en el contenedor con scroll. Al elegir fecha, devolver el foco al botón que abrió el calendario.
- **Componentes compartidos:** añadir opciones compatibles, como `max` opcional, y limitar los estilos específicos al contenedor de la ventana. No alterar el calendario de otras pantallas al ajustar el de pagos.
- **Ventanas en portales:** declarar los colores en la raíz de la ventana; no depender de que herede la clase visual de la pestaña desde la que se abrió.
- **Retroalimentación:** incorporar los ajustes aprobados a esta guía en el mismo cambio. Registrar valores finales y excepciones vigentes, evitando conservar alternativas descartadas como reglas.

Las reglas de negocio del pago (listar solo trabajos con deuda y bloquear registros sin saldo tanto en interfaz como en servidor) pertenecen a la lógica de pagos; conservarlas al rediseñar, sin imponerlas como reglas visuales a otras acciones.

### Zonas de adjuntar archivos: referencia final por tema

Aplicar a comprobantes y archivos del cliente mediante `.file-drop-zone`, dentro de las ventanas adaptadas. Usar blanco y acento azul, sin amarillo ni decolorar toda la sección.

- Fondo: `--surface` (`#ffffff`); texto principal `--fg`.
- Borde: `2px dashed var(--border-strong)` (`#b4bfce`).
- Radio: `16px`. Ícono: `--info` (`#1463d6`); separador `--line`.
- Al señalar una zona: fondo `--info-soft`, borde `--info`, también si la subida está deshabilitada. Esta respuesta es visual y no habilita la acción ni oculta el aviso de Drive.
- Aviso de Drive: `--muted`; selector de archivo con fondo `--bg`, texto `--fg-2` y opacidad `1`. Evitar reducir la opacidad de todo el fieldset para indicar deshabilitado; conservar el bloqueo nativo y los mensajes de estado.
- Conservar aviso y bloqueo si Drive no está conectado; no simular que el archivo puede subirse. Mantener los colores del texto legibles en el estado habilitado.

| Propiedad               | Modo claro         | Modo oscuro                            |
| ----------------------- | ------------------ | -------------------------------------- |
| Fondo de reposo         | `#ffffff`          | `#202123`                              |
| Borde discontinuo       | `2px`, `#b4bfce`   | Grosor del componente, color `#505359` |
| Texto principal         | `#111418`          | `var(--fg)`                            |
| Ícono de reposo         | `#1463d6`          | `var(--fg-2)`                          |
| Separador del ícono     | `#e2e7ef`          | `#393c41`                              |
| Aviso y detalles        | `#566174`          | `var(--muted)`                         |
| Fondo del selector      | `#f4f5f7`          | `#282a2e`                              |
| Texto del selector      | `#303946`          | `var(--fg-2)`                          |
| Borde del selector      | `#d8dee8`          | `#505359`                              |
| Opacidad del selector   | `1`                | `1`                                    |
| Fondo al pasar el mouse | `var(--info-soft)` | `var(--info-soft)`                     |
| Borde al pasar el mouse | `var(--info)`      | `var(--info-line)`                     |
| Ícono al pasar el mouse | `var(--info)`      | `var(--info)`                          |

En oscuro, usar los colores de texto del tema también durante la reacción azul. Mantener un fondo gris oscuro integrado con la ventana: no reutilizar el fondo blanco del modo claro. No volver al amarillo como fondo, borde, ícono o aviso de estas zonas. Los avisos de Drive deben seguir presentes.

Separar apariencia de disponibilidad: el hover azul no debe habilitar una subida bloqueada. La selección local de archivos tampoco prueba que se hayan guardado. Actualmente Nuevo trabajo permite seleccionar archivos del cliente sin persistirlos al crear; mantener registrada esa limitación y no presentarla como una integración de subida terminada.

## Aplicación: ventana Nuevo trabajo

- Reutilizar `payment-skin.css` y sus clases base para paleta, sombras, foco, escala de casillas, métodos de pago y calendario. Añadir `new-job-skin.css` para las diferencias de esta ventana; evitar otra copia de los mismos valores.
- Raíz: `payment-skin new-job-skin`. Ancho máximo `1240px`, ancho `calc(100vw - 24px)`, altura máxima `calc(100dvh - 24px)`.
- Mantener cuatro secciones (Cliente, Pedido, COBRO, ARCHIVOS ADJUNTOS), con radio `16px`, sombras comunes y escala de `1.015` al señalar o mantener foco. Sin redistribuir los campos al escribir.
- Distribución desde `1024px`: contenido y lateral de `340px`, ambos con scroll. Por debajo, apilar con un solo scroll en el cuerpo; padding `12px` y separación `16px` hasta `639px`.
- Secciones: título `18px` y numeración con fondo `--info-soft`, texto `--info`, radio `8px`. Tarjetas del resumen: título `16px`, peso `600`.
- Selecciones genéricas: borde `--info-line`, fondo `--info-soft`, texto `--info`. El paso actual también se destaca en azul; los completados conservan verde.
- Urgencias: colores semánticos Normal/Alta/Urgente; seleccionado con borde y línea interior de `1px` en su color. Botones de `52px` de alto. Con mouse y movimiento habilitado, base flex `1`, elegido `1.3`, señalado `1.5`; transición `320ms` y espera `60ms`.
- Medios de pago del adelanto: mismos factores y comportamiento de expansión que Registrar pago, conservando el valor al señalar otra opción.
- Fecha de entrega: calendario de la app con mínimo de hoy en Lima, sin máximo de hoy. Usar los mismos colores, panel y sombra del calendario de pagos. Adaptar `color-scheme` de la hora al tema.
- Calendario/lista abiertos: elevar su sección con `z-index: 5`.
- Resultados del tarifario: aplicar también el énfasis a la opción activa del `ItemPicker` (mouse o teclado), con escala `1.08`, radio `10px`, `z-index: 2` y sombra `0 8px 24px rgb(0 0 0 / 18%)`. Transición `220ms` con espera de `60ms`; otras opciones a opacidad `0.25`. Reservar `12px 4.5%` dentro del listado para evitar recortes sin mover las filas.
- Presentación del tarifario como el buscador de Registrar pago: campo con foco azul y flecha de cierre, panel flotante a `6px` bajo el campo, radio `16px`, sombra clara `0 12px 32px rgba(16,24,40,0.14)`. Lista con alto máximo `min(320px, 45dvh)`. Filas con código de `60px` de ancho, nombre `14px`, detalle secundario `12px` (modalidad, unidad y cantidad ya agregada), precio a la derecha con formato monetario; padding `10px 14px`. Conservar búsqueda, teclado y Personalizado. Al elegir, cerrar y limpiar el buscador para mostrar el ítem agregado.
- Total destacado: `28px`, peso `600`; conservar el cálculo y la animación numérica existentes. En claro, fondo blanco `--surface`, borde `--border`, importe `--fg`, ícono con fondo `--info-soft` y color `--info`, sombra `0 2px 8px rgba(16,24,40,0.05)`. Evitar una franja amarilla completa para un total informativo. En oscuro usar fondo `--info-soft`, borde `--info-line`, importe e ícono `--info`; fondo del ícono con `--info` al `15%`, igualando el azul de Cotización.
- Acciones laterales visibles con posición sticky en escritorio, sin fijarlas en móvil. Mantener permisos, validaciones, pasos, resumen, continuación de pedidos y confirmación de duplicados.
- Las animaciones respetan movimiento reducido mediante las reglas base de la ventana.

## Criterios finales para las siguientes ventanas

- **Cambios por tema:** limitar cada ajuste a `:root[data-theme="light"]` o `:root[data-theme="dark"]` según lo solicitado. Un ajuste oscuro no debe cambiar la versión clara aprobada.
- **Azul de interacción:** usar `--info-soft`, `--info-line` y `--info` para selección y respuesta al mouse. Mantener rojo/amarillo para urgencias y alertas; no teñir de amarillo todos los importes o adjuntos.
- **Superficies informativas:** en claro, preferir blanco con borde y sombra suaves; en oscuro, gris integrado o azul suave para destacar un resumen. Evitar una casilla blanca de alto contraste dentro de la ventana oscura.
- **Contraste:** cambiar conjuntamente fondo, texto, ícono y controles de una superficie. No indicar deshabilitado desvaneciendo toda una sección; conservar mensajes claros y la desactivación funcional.
- **Opciones y listados:** comprobar además de las casillas principales los métodos de pago, las urgencias y los resultados de búsqueda. Aplicar crecimiento/énfasis donde corresponda, con reserva de espacio y foco de teclado.
- **Formulario estable:** mantener la escala mientras un campo tenga foco. No mover las columnas o márgenes durante la escritura. No aplicar a un formulario la expansión agresiva del calendario de Trabajos.
- **Estado del registro:** esta aprobación cierra el ajuste visual de ambas ventanas; las limitaciones funcionales de archivos se documentan aparte. Actualizar esta guía si el usuario cambia un valor aprobado.

## Prueba visual vigente: atenuación más intensa

Por solicitud del usuario, probar opacidad de vecinos al 25% (0.25), antes 55%, en Inicio, listas de Trabajos y tarifario de Nuevo trabajo. Conservar el ítem activo sin atenuación y mantener los tiempos existentes. Este ajuste es experimental; el resto del diseño aprobado se conserva.

## Patrón aprobado: buscadores con lista flotante

El usuario aprobó la adaptación del tarifario de Nuevo trabajo al diseño del buscador de Registrar pago. Reutilizar este patrón en futuros selectores de trabajos, servicios o ítems, adaptando solo los datos de cada fila.

- Separar el campo y el panel flotante; no convertir todo el selector en una tabla incrustada con fondo distinto.
- Usar foco azul en el campo y flecha para cerrar la lista. Cerrar con Escape o clic fuera sin cerrar la ventana contenedora.
- En claro, panel blanco, borde fino, radio `16px` y sombra `0 12px 32px rgba(16,24,40,0.14)`; en oscuro, superficie y sombras del tema.
- Mostrar código a la izquierda, nombre y detalle en dos líneas, precio con moneda a la derecha. Conservar modalidad, unidad y cantidad agregada como detalle secundario cuando corresponda.
- Priorizar la fila activa con escala `1.08`, radio `10px`, fondo `--hover` y sombra `0 8px 24px rgb(0 0 0 / 18%)`; atenuar las demás a `0.25`. Este contraste queda aprobado para los buscadores de Registrar pago y tarifario. La prueba general de atenuación en otras zonas sigue pendiente de evaluación independiente.
- Animar durante `220ms` con espera de `60ms`. Reservar `12px 4.5%` en el listado para que la escala no corte código, texto o precio ni genere scroll horizontal.
- Conservar la selección con clic y teclado. En el tarifario, mantener Personalizado; cada elección con clic o Enter agrega una unidad, cierra la lista y limpia la búsqueda. Devolver foco al botón Agregar ítem, sin reabrir automáticamente.
- Limitar altura y mantener scroll vertical: Registrar pago `256px`; tarifario `min(320px, 45dvh)`. Mantener visibles el campo y las instrucciones al recorrer resultados.
- Elevar la sección que contiene el desplegable; no dejar que otra casilla lo cubra. Respetar movimiento reducido.

## Prueba visual: revelado progresivo de Nuevo trabajo

- Desenfocar contenido de secciones futuras con `blur(3px)` y opacidad `0.45`; mantener títulos legibles. Revelar mediante transición de filtro/opacidad de `320ms ease-out`.
- Usar el progreso de los pasos: Cliente válido revela Pedido; ciclo, descripción y al menos un ítem revelan COBRO; elegir un estado inicial válido y, cuando corresponda, un adelanto suficiente revela ARCHIVOS ADJUNTOS. Los ítems pertenecen al paso Pedido.
- Mantener visibles las secciones completadas. Si se quita un requisito anterior, volver a desenfocar las secciones siguientes.
- No bloquear campos: `:focus-within` revela temporalmente la sección para permitir correcciones y navegación con teclado. Mantener los avisos y acciones laterales legibles.
- Respetar movimiento reducido mediante la regla general de la ventana. Este efecto es una prueba solicitada y aún no reemplaza el estándar de todas las ventanas.

## Organización e interacciones finales de Nuevo trabajo

Última revisión: cambios confirmados con el usuario. Reutilizar las siguientes decisiones al adaptar listas editables y opciones de formularios; el desenfoque progresivo y la atenuación global conservan su condición de prueba donde así se indica.

Títulos finales de Nuevo trabajo: sección 03 «COBRO» y sección 04 «ARCHIVOS ADJUNTOS».

Confirmado: al seleccionarlo, animar escala `0.96 → 1.035 → 1` durante `450ms cubic-bezier(0.23, 1, 0.32, 1)` con halo azul de `4px` al `20%` en el pico (`55%`). Mostrar check cuyo trazo se dibuja de `stroke-dashoffset: 24` a `0`, con `stroke-dasharray: 24`, en `350ms ease-out`. Conservar validación del adelanto; la animación no representa un guardado.

Atajos de adelanto 50 % y Todo: escala `1.08` al señalar o enfocar con teclado, sombra `0 6px 16px rgb(0 0 0 / 18%)`, borde `--info`, `z-index: 2`. Transición de escala `220ms` con curva principal y espera de `60ms`; mantener el color del seleccionado sin cambiar su valor por hover. Respetar movimiento reducido.

Tacho de quitar ítem: aumentar solo el ícono a escala `1.35` en `180ms` con la curva principal al señalar el botón habilitado o enfocarlo con teclado. Conservar las restricciones de quitar y evitar desplazar las columnas.

En la lista de ítems agregados, el botón de quitar muestra solo el tacho rojo: botón `32px × 32px`, ícono `16px`, borde `--danger-line`, sin texto visible «Quitar». Conservar `aria-label` y tooltip descriptivos, así como las restricciones existentes para quitar ítems.

Entrada de ítems agregados en Nuevo trabajo: al montar una nueva fila, animar durante `450ms cubic-bezier(0.22, 0.61, 0.36, 1) both`: al `0%`, opacidad `0` y `translateY(-28px)`; al `70%`, opacidad `1` y `translateY(4px)`; al `88%`, `translateY(-2px)`; al `100%`, `translateY(0)`. El rebote debe ser pequeño y no alterar el flujo de la lista. No añadir destello ni mensaje de confirmación; se eligió solo la entrada deslizante. Conservar la clave estable de la fila para que editar su cantidad no repita la entrada. Desactivar con movimiento reducido.

Ítems ya agregados en Pedido: aplicar escala `1.035`, radio `10px`, fondo `--hover`, sombra `0 8px 24px rgb(0 0 0 / 18%)` y `z-index: 2` al pasar el mouse o contener un control con `:focus-visible`. El foco de un botón pulsado con el mouse no debe mantener la fila resaltada al salir. Transición de escala/opacidad `220ms` con espera de `60ms`; otras filas a opacidad `0.25`. Permitir overflow visible en la lista para no recortar el aumento. Mantener la escala mientras se edita una cantidad o un ítem personalizado, sin cambiar el orden ni los márgenes.

Organización aprobada de Nuevo trabajo: el editor de ítems pertenece a 02 · Pedido, debajo de la descripción. Agregar ítem y el buscador van antes de la lista de ítems agregados, también en el orden de navegación con teclado. 03 · COBRO conserva adicional, entrega, urgencia, total, estado inicial y adelanto. El revelado progresivo de COBRO exige un ítem en Pedido.

### Reglas al reutilizar estas interacciones

- Cerrar y limpiar el buscador después de cada selección para que el usuario vea el resultado en la lista. Devolver el foco a Agregar ítem, sin abrirlo automáticamente.
- Aplicar la entrada con rebote solo al montar una fila; las cantidades se modifican sobre la misma clave. No recrear la fila para animarla ni repetir la entrada con cada edición.
- Reservar el crecimiento grande (`1.08`) a opciones/buscadores; usar `1.035` en filas con controles editables y `1.015` en casillas de formulario.
- Diferenciar foco de teclado y clic del mouse: en filas editables usar `:has(:focus-visible)` para evitar que el resaltado quede pegado después de pulsar las flechas o el tacho.
- Animar el tacho y los atajos por separado de su fila; conservar nombres accesibles, controles deshabilitados y validaciones.
- Mantener las diferencias entre claro y oscuro al reutilizar las clases. No añadir destellos, mensajes ni nuevas señales visuales que no formen parte del efecto elegido.
- Verificar altas, búsqueda sucesiva, aumento de cantidades, retirada del mouse, selección de 50 %/Todo y cambio de estado, además del aspecto estático.

## Aplicación: resumen para el cliente como voucher

Implementación en `client-summary.tsx` y `summary-skin.css`; reutilizar la base de `payment-skin.css` para el marco y los controles. Este diseño se encuentra en revisión visual; no reemplaza los patrones ya aprobados de otras ventanas.

- Ventana: máximo `1100px`, radio `16px`, altura máxima `calc(100dvh - 24px)`. Cabecera común y dos columnas desde `768px`: vista previa flexible y panel de opciones de `340px`, ambos con scroll. En móvil apilar con scroll compartido.
- Paneles de opciones: sombras y escala `1.015` de la guía. Casillas de selección azules con foco visible; hover de opción `1.025`, transición `220ms` y espera `60ms`.
- Formatos: Imagen (PNG) y PDF. Factor flex del elegido `1.3`, señalado `1.6`; transición `320ms` con espera `60ms`. Mostrar estados ocupados y deshabilitar cambios mientras se prepara una exportación.
- Vista previa: fondo claro `#eef1f5` u oscuro `#222428`, trama discreta de puntos cada `16px`. Mostrar estado «Pedido por registrar» si el código aún no contiene correlativo definitivo.
- Hoja exportable `.client-voucher`: siempre blanca, texto `#20252d`, secundarios `#606977`; independiente del tema de la ventana. Ancho `420px`, máximo `100%`; padding del cuerpo `28px 26px 20px`; sombra `0 4px 10px rgb(0 0 0 / 10%), 0 18px 40px rgb(0 0 0 / 18%)`.
- Apariencia de voucher: franja superior oscura de `5px`, marca y código centrados, separadores discontinuos `1px #c1c8d2`, borde inferior dentado de `10px`.
- Marca `22px`, código `18px` monoespaciado, títulos de bloque `9px`, descripción `13px`, detalles `11px`, importes de ítem `12px`; total `29px`, peso `700`. No truncar los nombres del pedido al exportar: permitir varias líneas y cortar palabras largas si es necesario.
- Tabla de detalle: descripción y cantidad/unidad a la izquierda, importe con moneda a la derecha; columna de importe `94px`. Metadatos: cliente, curso/ciclo si existen, emisión y fecha/hora de entrega en Lima.
- Bloques de entrega/pago: fondo `#f3f5f8`, bordes suaves. Conservar opciones de mostrar detalle, recargo, adelanto/pendiente y Yape/Plin.
- En un borrador, llamar al pago «Adelanto previsto» y al bloque «Pago previsto»; no presentarlo como dinero registrado. Mantener el aviso de código definitivo al guardar.
- No mostrar responsables, personal que atendió, horas estimadas ni códigos del tarifario en el voucher.
- PNG y portapapeles: capturar únicamente la hoja con `pixelRatio: 2`, fondo blanco, esperando las fuentes. WhatsApp conserva el flujo de copiar imagen y abrir el chat para que el usuario la pegue y envíe; no enviar automáticamente.
- PDF: conservar impresión mediante navegador, tamaño A5 vertical y margen `10mm`; copiar solo la hoja, fijar su familia tipográfica calculada y quitar sombra/borde dentado en impresión. Mantener nombres completos y evitar cortes dentro de filas y bloques de pago; avisar si el navegador bloquea la ventana.
- En ambas salidas conservar el contenido seleccionado y los importes originales; no agregar números fiscales, pagos, políticas o integraciones inexistentes.

## Transiciones entre pestañas internas de Inicio

En el panel Por cobrar / Finalizados / Pagos hoy, usar `AnimatePresence` con `mode="wait"` e `initial={false}` para coordinar salida y entrada del contenido sin superponer listas clickeables. Mostrar Por cobrar primero y seleccionado por defecto al entrar a Inicio; Pagos hoy conserva su visibilidad según permisos.

- Dirección según el orden de las pestañas: entrada desde `8px` del lado elegido y salida de `5px` hacia el opuesto, con desvanecimiento.
- Salida `200ms`; entrada `360ms`; ambas con `cubic-bezier(0.4, 0, 0.2, 1)` para un cambio suave.
- Fondo de selección compartido mediante `layoutId` único por panel: `400ms cubic-bezier(0.4, 0, 0.2, 1)`, fondo `--line`, radio `6px`.
- Conservar números, filtros, contenido y permisos. No animar al pulsar de nuevo la pestaña activa. Vincular `tab` y `tabpanel` mediante identificadores accesibles.
- Con movimiento reducido, desplazamiento cero y duración cero tanto en contenido como en indicador.

## Aplicación: pestaña Clientes

Implementación en `clients-shell.tsx`, `clients-skin.css`, `client-list.tsx`, `client-detail.tsx` y `client-dialogs.tsx`. Reutilizar `payment-skin.css` para paleta y sombras, sin dar sombra al fondo general de la pestaña. Adaptación pendiente de aprobación visual del usuario.

- Distribución: directorio y contenido. Desde `768px`, columna izquierda `340px`; desde `1536px`, `380px`; separación y padding `20px`. En móvil, una vista a la vez (directorio o ficha), padding `16px`.
- Directorio: casilla de `16px` de radio, sombra común, cabecera con cantidad de clientes, botón Nuevo, buscador con halo azul y filtros Todos / Con pendiente / En curso. Alto de escritorio `calc(100dvh - 40px)`, posición sticky a `20px`, scroll propio.
- Cliente seleccionado: borde `--info-line`, fondo `--info-soft`, avatar cuadrado redondeado con iniciales y acento azul. Mostrar saldo pendiente o cantidad de trabajos y actividad; conservar enlaces y búsqueda por nombre/WhatsApp.
- Sin cliente seleccionado, mostrar bienvenida, estadísticas de clientes/actividad/saldo y hasta cinco clientes con pedidos recientes. Reutilizar los datos ya obtenidos por el layout; evitar otra consulta completa para esta bienvenida.
- Ficha: cabecera con datos y acciones; cuatro indicadores de trabajos, total pagado, pendiente y último pedido; tarjetas de preferencias/observaciones e historial de trabajos y pagos.
- Casillas: radio `16px`, sombras comunes; prioridad visual tras `60ms` mediante `data-hover-priority`. Activa `1.012`, KPI `1.025`, KPI vecinos `0.98`; transición `260ms` con curva principal. Desde `1536px`, KPI activo gana flex `1.5`.
- Preferencias y observaciones: alto base `240px`, activo `280px`, vecino `220px`; transición de altura `320ms`. En móvil, alto base `250px`. Conservar scroll interno y los controles de edición.
- Filas del directorio y actividad: escala `1.035`, sombra `0 8px 24px rgb(0 0 0 / 18%)`; observaciones `1.025`, sombra `0 6px 16px rgb(0 0 0 / 15%)`; historial `1.012`, sombra `0 6px 16px rgb(0 0 0 / 12%)`. Otras filas del mismo listado a opacidad `0.25`; transición `220ms`.
- Búsqueda: borde `--info`, halo `3px` al `14%`, transición `150ms`. Permitir borrar la búsqueda y conservar el atajo existente.
- Historial: filtros Todos / En curso / Por cobrar / Cotizaciones, búsqueda local por código, título o curso, orden por creación descendente. Filtrar sin alterar datos o importes; mostrar estado vacío específico cuando no haya coincidencias.
- Filtros con indicador compartido: `350ms cubic-bezier(0.4,0,0.2,1)`; aparición del contenido `300ms`, desplazamiento vertical de `5px` (directorio) o `6px` (historial), sin desplazamiento con movimiento reducido. Vincular tabs a su panel mediante atributos ARIA.
- Ventanas de cliente, preferencias, observación y eliminación: raíz `payment-skin client-modal`, foco azul y campos estables; opciones seleccionadas azules, alerta de aviso conserva amarillo semántico. Adaptar controles nativos al tema claro/oscuro.
- Mantener permisos de administración, edición de observaciones propias, confirmación al borrar, pulsación prolongada para eliminar, validaciones y tratamiento de clientes duplicados. No enviar mensajes ni registrar cambios al navegar o filtrar.
- Respetar movimiento reducido; los efectos no deben impedir usar el directorio ni editar con teclado.

## 16. Ventanas y pestañas de estadísticas

Referencia visual aprobada: imagen de estadísticas adjunta el 2 de diciembre de 2026. Conservar su jerarquía: franja de indicadores, gráfico principal panorámico, gráficos complementarios en parejas y tabla detallada al final. Trasladar esta composición a los datos de cada proyecto; no copiar nombres de bancos, cifras ni dimensiones de la captura como requisitos. Los valores numéricos siguientes son reglas de la guía, no mediciones extraídas de la imagen.

### Apariencia y jerarquía

- Reutilizar superficies del tema, bordes tenues, radios de `16px` y sombras comunes. En oscuro, mantener grises oscuros y controles neutros; el color pertenece principalmente a los datos.
- Encabezados compactos: título, periodo y acciones secundarias discretas. En cada gráfico puede haber una descripción breve que aclare la comparación; llevar explicaciones extensas, autores y avisos a «Acerca del proyecto», según los criterios generales.
- Dar protagonismo a cifras y gráficos. Evitar adornos, fondos de colores y textos que compitan con los datos. No trasladar el texto diminuto de una captura reducida a la interfaz real.

### Composición y adaptación

- Franja superior de indicadores: etiqueta y periodo discretos, cifra destacada y variación contextual debajo. En escritorio, presentarlos como una banda común con separadores verticales; en espacios pequeños, reorganizarlos sin comprimir el texto. Mostrar la unidad y distinguir variación porcentual de puntos porcentuales.
- Gráfico principal de ancho completo: evolución temporal con la entidad seleccionada y su referencia en primer plano, y las demás entidades como contexto tenue. Leyenda compacta próxima al encabezado, ejes y unidades legibles.
- Gráficos complementarios en parejas alineadas, con alturas y márgenes interiores coherentes. La referencia combina comparación mediante barras horizontales, distribución o cuota, y evolución de la entidad seleccionada. Elegir los tipos según la pregunta y los datos disponibles, sin rellenar casillas por obligación.
- Colocar la tabla detallada a todo el ancho al final, con agrupaciones de indicadores, separadores y alineación numérica consistente. Dar cabida a nombres completos mediante varias líneas; si requiere desplazamiento horizontal, mantener identificable el indicador de cada fila.
- Apilar los gráficos en pantallas pequeñas. Decidir la distribución por el ancho disponible del contenedor, incluyendo el espacio que ocupan barras laterales, no solo por el ancho de la pantalla.
- Al ampliar una ventana, recalcular el área de dibujo, ejes, etiquetas y contenido para ocupar el nuevo ancho: no estirar una imagen del gráfico. Al cerrar, recuperar el tamaño de la tarjeta y conservar selección, filtros y contexto.

### Gramática visual de los gráficos

| Elemento | Estilo |
| --- | --- |
| Serie seleccionada | Jade `#4bbcab`, línea continua de `3px` |
| Referencia o total | Mostaza `#e5b84b`, línea discontinua de `2.5px` |
| Series de contexto | Gris tenue, líneas de `1px` |
| Barras | Seleccionada en jade; restantes en gris |
| Referencia en un gráfico de barras | Marca mostaza discontinua con etiqueta y valor |
| Área bajo la curva | Color de la serie al `10%` de opacidad |
| Cuadrícula y ejes | Gris tenue, subordinados a los datos |

- Conservar el significado de cada color entre gráficos relacionados. Jade identifica la selección; no significa automáticamente un resultado favorable. Mostaza identifica la referencia, no una advertencia.
- Para categorías independientes, recurrir a la paleta general de gráficas y complementar con formas, tramas o tipos de línea. No convertir cada entidad contextual en una serie de color llamativo.
- Reservar rojo y verde para variaciones desfavorables y favorables cuando su interpretación esté justificada por el indicador; acompañarlos de signo, dirección y texto. Un aumento no siempre es favorable y una disminución no siempre es desfavorable.
- En modo claro, ajustar los tonos y el contraste de líneas, rellenos, cuadrícula y etiquetas juntos. Si se adapta un tono, mantener su función consistente en todos los gráficos relacionados.

### Gráfica favorita: evolución con contexto fantasma y exploración opcional

Patrón principal preferido por el usuario, precisado con las tres capturas del 2 de diciembre de 2026. Su valor es comparar una entidad con el conjunto sin perder de vista las demás: muchas líneas de contexto atrás y solo dos protagonistas delante. Usarlo para evoluciones temporales comparables, no imponerlo a indicadores sin una referencia válida.

**Composición y capas**

- Tarjeta panorámica de ancho completo. Encabezado arriba a la izquierda con identificador opcional, título y explicación breve; «Ver tabla» arriba a la derecha. Debajo, leyenda de las dos series principales y botón compacto «Explorar». No desplegar de entrada un catálogo de todas las entidades.
- Dibujar primero las series de contexto como líneas fantasma grises de `1px`, tenues pero distinguibles; encima, la referencia mostaza `#e5b84b` de `2.5px` y la entidad elegida jade `#4bbcab` de `3px`. Conservar las reglas de trazos de la tabla anterior. Las líneas fantasma permanecen visibles en ambos modos.
- La referencia representa el resultado del conjunto. Rotular con precisión su cálculo: «Promedio» solo si es un promedio; si la fuente proporciona un total, agregado o promedio ponderado, conservar ese significado y explicarlo brevemente. No calcular un promedio simple y presentarlo como total del sistema.
- Mantener los mismos ejes, unidades, periodos y dominio al alternar Explorar. No eliminar picos del contexto ni recortar el eje para favorecer las dos protagonistas.

| Estado | Información al recorrer el gráfico | Tratamiento de las líneas de fondo |
| --- | --- | --- |
| Normal, por defecto | Guía vertical en el periodo bajo el puntero y tooltip comparativo con periodo, referencia y entidad elegida, sus valores y unidad | Visibles como contexto; no capturan el puntero ni sustituyen el tooltip de las dos series principales |
| Explorar activado | Detectar la línea de contexto próxima al puntero; tooltip con entidad, periodo, indicador, valor y unidad de esa observación | Iluminar temporalmente solo la línea explorada en marfil `#e6e6e6`, con grosor de `3px`; mantener las demás tenues |
| Explorar desactivado de nuevo | Recuperar inmediatamente la comparación original de referencia y entidad elegida en el periodo recorrido | Quitar el realce temporal; conservar todas las líneas fantasma y la selección original |

**Comportamiento de Explorar**

- Interruptor explícito, apagado al abrir la gráfica. Aspecto de botón normal neutro: al activarse, superficie gris algo más clara, borde tenue y texto legible, sin acentos azules/morados, brillo excesivo ni panel adicional. Exponer su estado con `aria-pressed`.
- La exploración es temporal: recorrer otra entidad no cambia por sí solo la selección principal, los filtros ni la leyenda de comparación. Al salir del área de dibujo, retirar el tooltip y el realce transitorio.
- Resolver la proximidad sobre la geometría visible de las líneas, con tolerancia suficiente para no exigir acertar un trazo de `1px`. Estabilizar el cambio entre líneas cercanas con la espera general de `60ms`; no intercalar entidades rápidamente en cruces ni bloquear el seguimiento del periodo.
- Tooltip compacto, de superficie del tema y borde tenue. En modo normal, dos filas con muestras de línea, nombres y valores; en exploración, nombre de la entidad destacado y su dato. Mostrar el periodo correspondiente, sin listar todas las entidades del fondo.
- El clic en una observación conserva el enlace al registro exacto en la tabla descrito abajo. En modo normal debe identificar también cuál de las dos series se eligió; en exploración, usar la entidad explorada. No navegar a otra entidad solo por pasar el mouse.
- Proporcionar el mismo acceso a periodo, series y datos por teclado y toque, sin depender del hover; «Ver tabla» permanece disponible en ambos modos. Adaptar el marfil y los grises al modo claro para que el realce sea visible sin destellos.

**Comprobaciones específicas**

- Al abrir, se distinguen las dos protagonistas y las siluetas del conjunto sin una leyenda saturada.
- Con Explorar apagado, acercarse a una línea fantasma no reemplaza la información de la comparación principal.
- Con Explorar encendido, se puede identificar un pico llamativo del fondo, leer su entidad y dato, y localizarlo en la tabla.
- Al apagar Explorar, se recupera la comparación previa sin perder filtros, periodo, tamaño ni entidad elegida.

### Interacción entre gráfico y tabla

- Tooltip por hover, foco o interacción táctil: entidad, periodo, indicador, valor y unidad. Evitar que se recorte en los bordes o que cubra permanentemente el dato seleccionado.
- Ofrecer «Ver tabla» como alternativa directa en cada gráfico; conservar el indicador, entidad y periodo de origen al abrir o localizar el detalle.
- Al pulsar un dato, localizar el registro correspondiente, desplazar hasta él y resaltar la celda junto a sus valores relacionados. Si la tabla necesita otro periodo o filtro para mostrarlo, sincronizarlo explícitamente y permitir volver al contexto anterior; no seleccionar una fila aproximada.
- Resaltar con fondo y texto adaptados juntos al tema. No reutilizar colores de botones para iluminar columnas ni provocar destellos blancos en modo oscuro. Diferenciar selección persistente y hover transitorio.
- Aplicar a filas de tablas e historiales las reglas generales de crecimiento, sombra y atenuación, con espera de `60ms` y espacio para evitar recortes. El efecto no debe desplazar el objetivo del puntero ni impedir comparar cifras o editar controles.
- Ventanas flotantes: fondo desenfocado y moderadamente oscurecido, contenido nítido. Mantener acceso por teclado, foco visible, funcionamiento táctil y respeto al movimiento reducido; el desplazamiento al registro debe respetar también esa preferencia.

### Verificación antes de dar por terminado

- Revisar tamaño normal, ampliado, móvil y ambos temas. Comparar composición, proporciones y alineación con la referencia en el ancho real; indicar si la revisión visual no pudo hacerse.
- Comprobar que leyendas no desbordan, etiquetas no se superponen y nombres no quedan recortados sin acceso a su versión completa.
- Comprobar que gráficos, tooltips y tablas representan los mismos datos, filtros, periodos y unidades, y que el salto desde un dato llega a su registro exacto.
- No interpretar datos ausentes como ceros. Mostrar ausencia de datos de forma explícita; no conectar huecos como si hubiera observaciones ni usar colores que sugieran conclusiones incorrectas.

## 17. Información explicativa en tablas compactas

Referencia visual aprobada: tabla de factores «Por qué» adjunta el 2 de diciembre de 2026. Aplicar este patrón cuando una explicación contenga grupos de datos relacionados; no convertir texto narrativo sin estructura comparable en una tabla por obligación.

**Criterio principal:** compactar mediante organización y alineación, sin eliminar información ni volverla difícil de leer.

- Conservar el título general encima, la tabla pequeña en medio y las acciones relacionadas debajo. Llevar explicaciones técnicas extensas a un desplegable accesible, manteniendo el detalle disponible.
- Usar una fila por grupo o sentido de la información, por ejemplo «Hacia una baja» y «Hacia una subida». Mostrar el nombre del grupo una sola vez en la primera columna, alineado arriba y con énfasis moderado; evitar repetirlo en párrafos.
- En la segunda columna, disponer los factores como pares nombre–valor: nombre a la izquierda y valor a la derecha. Cada par ocupa su propia línea; mantener su asociación aunque el nombre ocupe varias líneas. Alinear los valores sobre una columna común, con cifras tabulares y tono secundario.
- Usar encabezados breves, separadores tenues y el fondo de la superficie del tema. No crear una tarjeta, etiqueta o insignia por cada dato. Mantener contraste suficiente en ambos temas.

| Propiedad | Valor de referencia |
| --- | --- |
| Texto del contenido | `12px` |
| Encabezados de columnas | `11px` |
| Separación entre factores | `6px` |
| Padding de celdas | `9px 10px` |
| Alineación del grupo | Arriba, énfasis moderado |
| Alineación del nombre del factor | Izquierda, admite varias líneas |
| Alineación del valor | Derecha, cifras tabulares y tono secundario |

- Estos tamaños son la referencia compacta; permitir zoom y adaptación sin fijar alturas que recorten texto. En móvil, ajustar los nombres y el ancho de las columnas, manteniendo cada nombre junto a su valor y sin ocultar contenido.
- Implementar encabezados y grupos con semántica de tabla cuando corresponda. Dentro de una celda, organizar cada par como una unidad; no separar todos los nombres y todos los valores en listas independientes que puedan desalinearse.
- Conservar signos, unidades, precisión y equivalencias originales. La agrupación expresa lo que dicen los datos: no inferir una dirección favorable/desfavorable ni una relación causal solo por el diseño.
- Verificar nombres largos, varios factores por grupo, valores de distinto ancho, móvil, zoom y ambos temas. La tabla debe seguir siendo legible y permitir identificar sin ambigüedad el valor de cada factor.

## Prueba: suspender hover durante el scroll

- Mientras se desplaza la página o un contenedor interno, incluidos modales y listas, suspender los estilos activados por hover y por `data-hover-priority`.
- Recuperar los efectos tras `180ms` sin eventos de scroll. Conservar clics, edición, foco de teclado y desplazamiento; no desactivar eventos del puntero ni cubrir la interfaz con una capa.
- Implementación global: `ScrollHoverGuard` marca `data-scroll-active` en la raíz y los selectores reactivos quedan condicionados a su ausencia. Las sombras base y los estados seleccionados se mantienen.
- Estado experimental solicitado por el usuario; pendiente de comprobar la sensación visual al desplazarse.

## Aplicación: Agenda

- Superficies neutras y sombras comunes; radios principales `16px`. Conservar los colores semánticos de entregas: en curso, por tomar, atrasados y finalizados.
- Cabecera compacta con periodo y navegación. KPIs de cifra `30px`, icono sobre superficie neutra; en móvil cifra `26px`.
- Calendario como contenido principal. La barra lateral aparece junto a él solo desde `1480px` de ancho del contenedor; antes, Atrasados y Próximos se sitúan debajo en pareja y se apilan en móvil.
- Semana con siete columnas de al menos `140px`, ancho mínimo del tablero `1050px` y scroll horizontal cuando haga falta. Casillas de día de alto mínimo `380px`; hoy se distingue por la superficie y la etiqueta «Hoy», sin borde superior grueso, contorno reforzado ni sombra interior de acento. Mantener el borde fino común de los días. Mostrar estado vacío por día.
- Cada entrega muestra cliente, hora, título y código. Conservar navegación al trabajo, acción Tomar, expansión de días, vista mensual, filtro de responsable y permisos.
- Filtro personalizado con foco inicial en la opción seleccionada, flechas, Inicio/Fin y Escape. Selección neutra.
- Hover delegado con espera `60ms`: filas y entregas escala `1.035`, KPI `1.025`, sombra común; otras entregas del mismo día o filas del mismo panel a opacidad `0.25`. Suspender durante scroll mediante la regla global; respetar movimiento reducido.
- Implementación en `agenda-board.tsx` y `agenda-skin.css`. Validada con ESLint y TypeScript; pendiente de revisión visual en navegador.
