# SPEC.md — Especificación funcional de PAU·TA (clon moderno de MR2-Dubbing v3.3)

> **Estado:** borrador normativo v1.1  
> **Fecha:** 2026-12-03  
> **Producto:** **PAU·TA** — identificador `com.pauta.studio`.  
> **Base documental:** `_referencia_original/manual_mr2_texto.txt` (MR2-Dubbing v3.3 rev.17, enero 2019), `_referencia_original/cnv_schema.sql`, `_referencia_original/cnv_datos.txt`, `_referencia_original/settings`, `_referencia_original/1`, `_referencia_original/2`, `_referencia_original/macros`, `_referencia_original/Actores.txt`, base Access `_referencia_original/cnv`, capturas del `Manual MR2-Dubbing.pdf` y assets de `PAUTA Studio Assets/`.  
> **Objetivo:** replicar al 100 % los flujos clásicos de MR2-Dubbing (pautado, ajuste, TC/offset, El Gráfico, Estadillo, Agenda/Convocatorias y DubCard) sobre Rust + Tauri v2 + React, añadiendo una capa moderna sin romper archivos, atajos ni resultados.  
> **Alcance de este documento:** motor legacy 1:1 (capítulos 1-8), mejoras v2 (capítulo 9), interfaz **PAU·TA Studio** (capítulo 12) y plan de implementación/empaquetado (capítulo 13).

---

## 0. Cómo leer esta especificación

### 0.1 Niveles de certeza

Cada afirmación relevante lleva una marca:

| Marca | Significado |
|---|---|
| **[M]** | Confirmado por el manual de MR2. |
| **[A]** | Confirmado por los archivos de ejemplo (`settings`, bancos `1`/`2`, `macros`, `Actores.txt`, `cnv_schema.sql`). |
| **[C]** | Confirmado por captura del PDF (interfaz, etiqueta o formato visible). |
| **[I]** | Inferido de forma razonable; debe validarse con una muestra real o con el binario original. |
| **[P]** | Propuesta de PAUTA v2; no forma parte del comportamiento legacy. |
| **[?]** | Dato no documentado en las fuentes disponibles. |

### 0.2 Principio rector

PAUTA debe ser **compatible por defecto**:

1. Los archivos legacy se leen sin pérdida y, si no se modifican, se vuelven a escribir con el mismo contenido lógico, codificación y fin de línea.
2. Los flujos de teclado clásicos siguen funcionando sin configuración.
3. Los resultados de cómputo (takes por personaje, gráfico, estadillo, convocatorias) coinciden con MR2.
4. Las mejoras v2 son **opcionales, reversibles y no bloqueantes**.

### 0.3 Mapa de requisitos

| Requisito de producto | Dónde se especifica |
|---|---|
| **1. Motor clásico 1:1** | Capítulos 2 (texto, TC, personajes, marcas, subtítulos), 3 (editor/menús/atajos), 4 (El Gráfico, Estadillo, reparto), 5 (Agenda/Convocatorias), 6 (DubCard), 7 (estructura posicional de `settings`, bancos `1`/`2`, `macros`, `Actores.txt` ISO-8859-1, `cnv`) y 8 (`.mr2x`). |
| **2. Interfaz PAU·TA Studio** | Capítulo 12 completo: shell, barra lateral de seis vistas, estética oscura/clara, tipografía, paleta `Cmd+K`/`Ctrl+K`, contadores, accesibilidad. |
| **3. Mejoras v2** | Capítulo 9: vídeo + waveform + sync bidireccional, búsqueda, temas, keymaps, revisiones `14A/14B` (9.10), importadores `.srt`/`.docx` (9.8), PDF de atril y Excel/CSV (9.9). |
| **4. Plan y empaquetado** | Capítulo 13: fases F0-F9, estructura del workspace, `.dmg` macOS, `.msi`/`.exe` Windows, `tauri.conf.json`, iconos de `PAUTA Studio Assets/`, CI/CD y QA. |

---

## 1. Glosario y convenciones

| Término | Definición |
|---|---|
| **Guión / texto** | Documento `.txt` o `.rtf` con el texto teatral y los códigos de tiempo. |
| **Take** | Bloque de guión delimitado por una cabecera `TAKE #n` y su TC. Agrupa una o varias intervenciones. |
| **Pautado** | Proceso de dividir el texto continuo en takes y asignarles TC. |
| **Pautado automático adaptativo** | Algoritmo que corta el texto en takes según longitud, personajes, signos de puntuación y tolerancias. |
| **Pautado por personaje** | Corte de take cada vez que termina la intervención de un personaje. |
| **Ajuste** | Trabajo fino de sincronía labial dentro de un take, con reproducción en bucle y texto original/traducido. |
| **TC** | Timecode o código de tiempo. En pantalla/`HH:MM:SS:FF`; en cabeceras de take legacy, normalmente `HH:MM:SS`. |
| **Offset** | Desplazamiento uniforme de TC sobre un rango de takes para corregir un cambio de código de la imagen. |
| **Resincronizar TC** | Reasignar el TC del primer take de un rango; el resto se desplaza con el mismo offset. |
| **Sincronizar TC con imagen** | Hacer que el TC interno del programa coincida con el TC quemado en el vídeo. |
| **El Gráfico** | Matriz personaje × take que marca las intervenciones y calcula totales por personaje, actor, color y rollo. |
| **Estadillo** | Informe de producción con takes por personaje, actor, color y rollo, y tiempo estimado de doblaje. |
| **Convocatoria / Agenda** | Citación de actores a sala por fecha, sala, técnico y turno de mañana/tarde, con reparto de takes y horas. |
| **Cast** | Listado de personajes y actores del proyecto; se imprime/exporta desde El Gráfico. |
| **DubCard** | Ficha resumen del proyecto para plataformas: título, personajes/actores y equipo técnico. |
| **Banda aparte** | Grabación de un actor por separado, sin interacción directa con el resto en la misma sesión. |
| **Rollo / bobina** | Agrupación de takes por rollo de película; afecta a los recuentos por rollo. |
| **XLM** | Nombre que usa MR2 para su exportación “Excel”; en PAUTA se conserva la etiqueta y se ofrece `.xlsx`/`.xml` modernos. |
| **`.mr2x`** | Formato de proyecto moderno de PAUTA, SQLite, descrito en el capítulo 8. |
| **Revisión (`14A`, `14B`)** | Take vinculado a un take base que lo sustituye o complementa; se define en 9.10. |
| **Take efectivo** | Take que cuenta según la política de revisión activa (`latest`, `all` o `base`). |
| **Perfil Classic / Studio** | Conjunto de menús y atajos. Classic replica MR2; Studio usa convenciones modernas (capítulo 12). |
| **Waveform** | Representación de la amplitud del audio bajo la línea de tiempo, usada para ajuste y navegación. |
| **Paleta de comandos** | Buscador global de acciones, takes, personajes y ajustes (`Cmd+K`/`Ctrl+K`). |

Convenciones de este documento:

- `TAB` = tabulador real (`\t`).
- `CRLF` = `\r\n`.
- Los rangos de líneas se refieren a los archivos de `_referencia_original`.
- “Legacy” = MR2-Dubbing v3.3.
- “v2” = PAUTA.

---

## 2. Formato de texto de guion de MR2

### 2.1 Archivos, codificación y presentación

**[M]** MR2 trabaja con dos tipos de texto: `.TXT` y `.RTF`. Los `.DOC` deben abrirse en Word y guardarse como `.RTF`.

**[M]** Tras abrir un texto conviene ejecutar **Comandos Especiales → Forzar restaurar texto con errores (perdiendo el formato)**. La restauración deja el texto:

- en **Arial 12**;
- con sangría/tabulación adecuada;
- con una media de **60 caracteres por línea**;
- sin espacios ni tabulaciones anómalas.

**[C]** El editor muestra el guión con tipografía proporcional (Arial) y las líneas de personaje alineadas con tabulador. La vista de El Gráfico usa tipografía monoespaciada. PAUTA usa `Courier Prime` + `JetBrains Mono` en el perfil Estudio, **Arial 16 px / 1.7** en el perfil Classic (12.5.6) y Arial 12 para la exportación legacy.

**Codificación legacy:**

| Archivo | Codificación | Fin de línea | Notas |
|---|---|---|---|
| Texto `.txt` | ANSI/Windows-1252 (compatible ISO-8859-1) | CRLF | Aceptar UTF-8 con BOM al importar; escribir CP1252 en modo legacy. |
| Texto `.rtf` | RTF ANSI/`\ansicpg1252` | CRLF | Conservar runs, colores, tabulaciones y texto oculto. |
| `settings` | ANSI/CP1252 | CRLF | 59 valores lógicos; ver 7.1. |
| `1`, `2` | ANSI/CP1252 | CRLF | 44 valores por banco; ver 7.2. |
| `macros` | ANSI/CP1252 | CRLF | 4 pares; ver 7.3. |
| `Actores.txt` | ISO-8859-1 (acepta CP1252) | CRLF | Un actor por línea; ver 7.4. |
| `cnv` | Microsoft Access Jet 4.0 | N/A | Base de datos del proyecto; ver 7.5. |

**Regla de round-trip [P]:** si el usuario no edita un archivo legacy, PAUTA no lo reescribe. Si lo edita, conserva codificación, CRLF, comillas, espacios significativos y valores desconocidos.

#### 2.1.1 RTF: qué se debe conservar

MR2 depende de Word/RTF para el formato, el color y el texto oculto. El parser RTF de PAUTA debe ser conservador:

| Elemento | Tratamiento |
|---|---|
| Cabecera `\rtf1\ansi\ansicpg1252` | Conservar; no convertir a UTF-8 dentro del RTF salvo reescritura completa. |
| `\fonttbl`, `\colortbl`, `\stylesheet` | Conservar tablas y referencias. |
| `\par`, `\line`, `\tab`, `\page` | Respetar saltos, tabulaciones y páginas. |
| `\b`, `\i`, `\ul`, `\strike` | Conservar negrita, cursiva, subrayado y tachado. |
| `\cfN`, `\highlightN` | Conservar color de texto y resaltado. |
| `\v` / texto oculto | Conservar y permitir mostrar/ocultar como MR2. |
| Marcas de control de Word | No eliminar sin permiso; “Forzar restaurar” es la única operación destructiva. |
| `\uN` y caracteres `\'hh` | Decodificar para edición y reemitir de forma estable. |
| Grupos desconocidos | Preservar en un árbol genérico; no descartar. |

**Decisión [P]:** PAUTA puede editar el texto en un modelo interno, pero al guardar RTF reconstruye solo los runs modificados y conserva el resto del árbol. Si no puede garantizar el round-trip, guarda una copia `.rtf.bak` y avisa.

### 2.2 Gramática formal

La siguiente gramática describe el formato observado y documentado. El parser debe ser **tolerante en lectura** y **conservador en escritura**.

```ebnf
documento          := { linea | linea_take | linea_rollo | linea_vacia } ;

linea_vacia        := CRLF ;

linea_take         := [ separador CRLF ] "TAKE #" numero CRLF tc_take CRLF ;
separador          := "-" { "-" } ;              (* >= 3; en el ejemplo, 83 *)
numero             := digito { digito } ;        (* 1-based *)
tc_take            := HH ":" MM ":" SS [ ":" FF ] ;  (* legacy: HH:MM:SS *)
tc_completo        := HH ":" MM ":" SS ":" FF ;
tc_corto           := "(" ( SS | MM ":" SS ) ")" ;

linea_personaje    := "*" nombre "*" TAB texto CRLF ;
linea_personaje_sola := "*" nombre "*" CRLF ;    (* tolerado: texto en líneas siguientes *)

nombre             := caracter { caracter } ;    (* sin "*" ni TAB; ver 2.4 *)
texto              := caracter { caracter } ;    (* puede contener TAB, paréntesis, "/" *)

linea_rollo        := [ separador CRLF ] "ROLLO #" numero CRLF ;  (* [P] extensión; ver 2.7 *)

marca_sincronia    := "(" texto ")" | "/" ;
cambio_secuencia   := "--[CA-SE]--" ;            (* el manual lo muestra como --[CA-SE]— *)
```

**Reglas de lectura:**

1. Se aceptan saltos `CRLF` y `LF`; se normalizan internamente, pero se conserva el estilo original al guardar.
2. Se aceptan líneas de separación con cualquier número de guiones ≥ 3. La cabecera `TAKE #n` puede aparecer sin separador; el writer siempre emite separador.
3. Se acepta `TAKE n` además de `TAKE #n` **[I]**.
4. Se acepta TC de take con o sin frames. Si hay frames, se conservan en el modelo interno.
5. Se acepta cualquier línea que no case con la gramática como **texto literal**; nunca se descarta en silencio.
6. Los espacios iniciales/finales de las líneas de personaje se conservan; el nombre se recorta solo para comparación.

### 2.3 Cabecera de take y código de tiempo

**[M][C]** El formato canónico observado es:

```text
-----------------------------------------------------------------------------------
TAKE #1
01:00:12
```

Detalles:

- La línea de guiones del ejemplo tiene **83 guiones**. El parser acepta desde 3; el writer legacy usa 83.
- `TAKE #1`: el número empieza en 1 y es correlativo. El orden de inserción es irrelevante: **Contar Takes** renumera en orden de documento.
- El TC de cabecera legacy es `HH:MM:SS` (ejemplo `01:00:12`, `00:00:09`). **[C]**
- El TC completo de la aplicación es `HH:MM:SS:FF` (barra de proyecto, diálogo de sincronía, subtítulos). **[C]**
- **[?]** No está documentado si MR2 trunca o redondea los frames al escribir la cabecera. PAUTA conserva el TC completo en `.mr2x` y, al exportar a TXT legacy, trunca a segundos por defecto; se validará con una muestra real.
- La UI de sincronía muestra un control `<0>` junto al TC, pero el manual no aclara si es drop-frame, ajuste de frames o reset. **[C][?]** En texto no se documenta marcador de drop-frame; PAUTA lo guarda como metadato del proyecto y acepta `;` como separador de frames (`HH:MM:SS;FF`).
- La cabecera de take puede ir seguida de líneas de personaje y texto; no hay una línea de cierre de take. El siguiente `TAKE #n` cierra el anterior.

**Variantes aceptadas [P/I]:**

| Variante | Ejemplo | Tratamiento |
|---|---|---|
| Sin frames | `01:00:12` | Válida; frames = 00. |
| Con frames | `01:00:12:15` | Válida; se conserva. |
| Drop-frame | `01:00:12;15` | Válida; se marca drop-frame. |
| Sin separador | `TAKE #7` | Válida; se infiere cabecera. |
| Separador corto | `---` | Válido; se normaliza a 83 al escribir legacy. |
| Separador con texto | `--- TAKE #7 ---` | Aceptado como cabecera **[P]**; no se genera así. |
| Revisión PAU·TA | `TAKE #14A` | Extensión v2 (ver 9.10); el parser la acepta, el modo legacy estricto avisa al exportar. |

**Nota de gramática:** la producción `numero` de 2.2 describe el modo legacy. PAU·TA acepta además `numero [ "A"…"Z" ]` como clave de revisión; el sufijo no forma parte del número base y se modela aparte (9.10.2).

**Escritura legacy:**

```text
-----------------------------------------------------------------------------------
TAKE #<n>
<HH:MM:SS>
```

Cuando el TC tenga frames ≠ 0, PAUTA avisa y ofrece: (a) truncar a segundos (comportamiento legacy), o (b) escribir `HH:MM:SS:FF` (modo extendido, no garantizado en MR2).

### 2.4 Personajes

**[M]** MR2 detecta un personaje cuando el nombre está entre asteriscos:

```text
*NATALIE*
*SASHA*
*JACK*
```

**[M][C]** Entre el personaje y su texto debe haber un **tabulador**:

```text
*NATALIE*	TAB	El avión está a punto de aterrizar.
*SASHA*	TAB	Lo esperaremos en el aeropuerto.
```

Reglas:

1. El nombre incluye los asteriscos para el límite de longitud.
2. **[M]** El manual recomienda **≤ 15 caracteres** incluyendo asteriscos; si se supera, el programa puede contar mal los takes.
3. **[M][A]** La opción “Personajes de 35 caracteres (no recomendado)” permite hasta 35. El valor por defecto de `settings` es `20` (slot 57); por tanto, el límite efectivo por defecto es 20 y el recomendado sigue siendo 15.
4. **[M]** Ejemplo incorrecto: `*HOMBRE RADIO POLICIA*` (22). Correcto: `*HOM.R.POLICIA*` (15).
5. No se permiten `*` ni `TAB` dentro del nombre.
6. El nombre puede contener puntos, guiones, números, acentos y espacios (`*HOM.R.POLICIA*`, `*NARRADOR*`, `*SUBTÍTULO*`).
7. Se acepta una línea que solo contiene `*PERSONAJE*`; el texto puede ir en líneas siguientes. El caso canónico es nombre + TAB + texto en la misma línea.
8. Los nombres son **case-sensitive** para la exportación de subtítulos: `*SUBTITULO*`, `*Subtitulo*` y `*SUBTÍTULO*` son distintos. **[M]**
9. La comparación para conteo puede ser case-insensitive **[I]**, pero la exportación de subtítulos debe respetar la lista exacta configurada.

**Reparación de asteriscos [M]:**

- **Reparar/Insertar `*`**: si el texto tiene el formato `PERSONAJE<TAB>Texto`, inserta los asteriscos que falten para dejarlo como `*PERSONAJE*<TAB>Texto`.
- **Arreglar `*` en texto seleccionado (F9)**: seleccionar el nombre con doble clic y pulsar F9 para envolverlo en asteriscos.
- **Copiar personaje SIN cortar take (F7)**: copia `*PERSONAJE*` + TAB, listo para pegar.
- **Cortar take insertando último personaje (F8)**: corta el take y pega el nombre del personaje en una línea nueva.
- **Cortar take insertando último personaje + cambio de secuencia (F4)**: igual que F8, añadiendo el cambio de secuencia.
- **Cambio de secuencia (F12)**: inserta `--[CA-SE]--` (el manual lo muestra como `--[CA-SE]—`).

### 2.5 Acotaciones y marcas de sincronía

Las marcas son **texto literal insertado por macros**. MR2 no las interpreta para el cómputo; sirven para que el actor y el director sepan cómo ejecutar la línea. Se insertan normalmente al final del nombre o dentro del texto.

**Banco 1 (`1`) — marcas de producción:**

| Slot | Texto exacto | Espacios significativos |
|---:|---|---|
| 1 | `" (ON) "` | espacio inicial y final |
| 2 | `" (OFF) "` | espacio inicial y final |
| 3 | `" (G)"` | espacio inicial |
| 4 | `" (GS)"` | espacio inicial |
| 5 | `" (CP) "` | espacio inicial y final |
| 6 | `" (DE) "` | espacio inicial y final |
| 7 | `" (AD LIBS)"` | espacio inicial |
| 8 | `" (P) "` | espacio inicial y final |
| 9 | `" (TLF) "` | espacio inicial y final |
| 10 | `" (FILTR) "` | espacio inicial y final |
| 11 | `" (TAP) "` | espacio inicial y final |
| 12 | `" (TV) "` | espacio inicial y final |
| 13 | `" (RADIO) "` | espacio inicial y final |
| 14 | `" (SORBE) "` | espacio inicial y final |
| 15 | `" (BESO)"` | espacio inicial |
| 16 | `" (GRITO)"` | espacio inicial |
| 17 | `" (RESP)"` | espacio inicial |
| 18 | `" (SILBA)"` | espacio inicial |
| 19 | `" (ORIGINAL)"` | espacio inicial |
| 20 | `" / "` | espacio inicial y final |
| 21-22 | `""` | vacíos |

**Banco 2 (`2`) — marcas y personajes de ejemplo:**

| Slot | Texto exacto | Espacios |
|---:|---|---|
| 1 | `"(VO)"` | sin espacios |
| 2 | `"(RISA)"` | sin espacios |
| 3 | `"(G)"` | sin espacios |
| 4 | `"(BESO)"` | sin espacios |
| 5 | `"(AMBIENTE)"` | sin espacios |
| 6 | `"(RADIO)"` | sin espacios |
| 7 | `"(RIE)"` | sin espacios |
| 8 | `"(LLORA)"` | sin espacios |
| 9 | `"(DE)"` | sin espacios |
| 10 | `"(ON)"` | sin espacios |
| 11 | `"(OFF)"` | sin espacios |
| 12 | `"(VO)"` | sin espacios |
| 13 | `"(RISA)"` | sin espacios |
| 14 | `"(G)"` | sin espacios |
| 15 | `"(BESO)"` | sin espacios |
| 16 | `"(AMBIENTE)"` | sin espacios |
| 17 | `"(RADIO)"` | sin espacios |
| 18 | `"(RIE)"` | sin espacios |
| 19 | `"(LLORA)"` | sin espacios |
| 20 | `"*JUAN*"` | personaje + TAB (flag 1) |
| 21 | `"*ELSA*"` | personaje + TAB (flag 1) |
| 22 | `"*SANDRINE*"` | personaje + TAB (flag 1) |

**Convenciones de sala [I]:** `(ON)` entrada/on-screen, `(OFF)` fuera de cámara, `(G)` grito, `(GS)` grito seco, `(CP)` cuerpo/caída, `(DE)` de espaldas, `(AD LIBS)` improvisación, `(P)` pensamiento, `(TLF)` teléfono, `(FILTR)` filtro/telefonía, `(TAP)` tapado, `(TV)` televisión, `(RADIO)` radio, `(SORBE)` sorber, `(BESO)` beso, `(GRITO)` grito, `(RESP)` respiración, `(SILBA)` silbido, `(ORIGINAL)` idioma original, `/` pausa o solapamiento, `(VO)` voz original, `(RISA)` risa, `(AMBIENTE)` ambiente, `(RIE)` ríe, `(LLORA)` llora. **No son semántica de cómputo**; son marcas de interpretación.

**Regla [P]:** PAUTA puede ofrecer un panel de marcas con etiquetas y ayuda, pero al insertar debe usar el texto exacto del banco, incluidos los espacios. No debe “normalizar” `" (ON) "` a `"(ON)"`.

### 2.6 Subtítulos

**[M][C]** El formato correcto es:

```text
*SUBTÍTULO*	TAB	00:44:25:00 / 00:44:27:00 / Texto en idioma original / Texto en idioma traducido
```

Reglas:

1. El “personaje” debe ser exactamente uno de los nombres configurados en **Opciones → F3 (Subtítulos)**.
2. Por defecto se exportan: `INSERTO / SUBTÍTULO / SUBTÍTULOS / TÍTULO / SUBTITULO / SUBTITULOS / TITULO / SUBTITULADO / INSERT / INSERTS / TÍTOL / TITOL / SUBTÍTOL / SUBTÍTOLS / SUBTITOL / SUBTITOLS`.
3. La comparación es exacta, incluyendo mayúsculas, minúsculas, acentos y espacios. `*SUBTITULO*` ≠ `*Subtitulo*` ≠ `*SUBTÍTULO*`.
4. Los TC son completos `HH:MM:SS:FF`, separados por ` / `.
5. Para `.srt` solo se admite **una línea de texto en un idioma**. Para Excel/XLM se admiten original y traducción.
6. **F3** añade TC IN y TC OUT. Si la opción “TC IN / TC OUT (sumando dos segundos)” está marcada, añade ambos con 2 s de diferencia; si no, hay que pulsar F3 dos veces (primero entrada, luego salida). **[M]**
7. La exportación XLM genera columnas: TC IN, TC OUT, texto original, texto traducido. **[C]**
8. La exportación SRT usa el formato estándar SRT (`HH:MM:SS,mmm --> HH:MM:SS,mmm`), derivado de los frames según el framerate del proyecto. **[P/I]**
9. La lista de nombres es editable en Opciones; hay que pulsar **Guardar Configuración** para persistirla. **[M]**
10. Un nombre marcado como subtítulo se cuenta como personaje normal en El Gráfico/Estadillo salvo que el flujo de producción decida excluirlo explícitamente. **[I]**

**Nombres de archivo observados [C]:**

- `DEMO SUBTITULOS(XLM).xlm`
- `DEMO SUBTITULOS (SRT).srt`

Patrón recomendado: `<proyecto> SUBTITULOS(XLM).xlm` y `<proyecto> SUBTITULOS (SRT).srt`, con opción de nombres modernos `.xlsx`/`.srt`.

### 2.7 Cambio de secuencia, rollos y otras marcas

**Cambio de secuencia [M]:**

```text
--[CA-SE]--
```

El manual lo muestra con un guion em (`--[CA-SE]—`) por tipografía. El parser acepta `--[CA-SE]--`, `--[CA-SE]—` y variantes con espacios; el writer emite `--[CA-SE]--`.

**Rollos / bobinas [M][?]:**

- Existe el botón **Insertar rollo nuevo en el texto** y **Contar Takes** cuenta “takes y rollos”.
- El manual no documenta la sintaxis exacta del marcador de rollo.
- **[P]** PAUTA reconoce y conserva las formas `ROLLO #n`, `--[ROLLO n]--` y `ROLLO n` como extensión, y no altera líneas desconocidas. La forma exacta se validará con un guion real.
- Los recuentos por rollo/bobina aparecen en El Gráfico y el Estadillo si existen rollos.

**Sustituir hasta el siguiente personaje por “/(TC)” (F1) [M]:**

- Se coloca el cursor al final del texto antes de la siguiente intervención del `NARRADOR`.
- F1 inserta una barra `/`, el TC actual y el siguiente texto del narrador, **sin** `*NARRADOR*`.
- Patrón esperado: `/ <TC> <texto>`; el espaciado exacto no está documentado. **[?]**
- Es útil en documentales con narrador continuo.

**TC corto [M]:**

- La tecla `.` del teclado numérico inserta el TC entre paréntesis a la derecha del cursor.
- Por defecto inserta los segundos: `(02)`.
- Si la opción “Añadir minutos y segundos” está activa, inserta `(mm:ss)`: `(02:24)`.
- Este TC corto es una marca de ajuste, no una cabecera de take.

### 2.8 Reglas de conteo

**[M][I]** El modelo de cómputo es:

1. Un **take** es el bloque entre `TAKE #n` y el siguiente `TAKE #n`.
2. Cada `*PERSONAJE*` dentro del take es una **intervención**.
3. Para el total de un personaje se cuenta **un take por bloque**, aunque el personaje intervenga varias veces dentro del mismo bloque. Esto es lo que el manual llama “MR2 no cuenta takes dobles”.
4. El Gráfico marca una `X` en la intersección personaje × take si el personaje aparece al menos una vez.
5. Las marcas `ST`, `VO`, `R`, `S` **no cuentan** el take para el actor; `O` **sí cuenta** y es una marca visual. **[M]**
6. Los personajes especiales (`INSERTO`, `SUBTÍTULO`, etc.) se cuentan como personajes normales salvo que el flujo de subtítulos los trate aparte.
7. **Contar Takes** renumera las cabeceras en orden de documento y cuenta rollos. **[M]**
8. El total de takes del proyecto para convocatorias es la suma de takes computables por personaje/actor, no el número de cabeceras. **[I]**

**Ejemplo:**

```text
TAKE #1
00:01:00
*MARTA*	Hola.
*LAURA*	Hola.
*MARTA*	¿Qué tal?
```

- MARTA: 1 take (no 2).
- LAURA: 1 take.
- Total de cabeceras: 1.

### 2.9 Operaciones de edición sobre el texto

**[M]** El área de texto se comporta como un editor estándar: `Ctrl+C`, `Ctrl+X`, `Ctrl+V`, `Ctrl+Z`, selección con ratón, menú contextual.

Operaciones específicas:

| Operación | Atajo | Efecto |
|---|---|---|
| Copiar | `Ctrl+C` | Copia selección. |
| Cortar | `Ctrl+X` | Corta selección. |
| Pegar | `Ctrl+V` | Pega selección. |
| Deshacer | `Ctrl+Z` | Deshace última acción. |
| Seleccionar todo | `Ctrl+E` | Selecciona todo el documento. **[C]** |
| Buscar/Reemplazar | `Ctrl+B` | Abre el diálogo. **[C]** |
| Insertar take | `0` (numpad) o botón `PEGAR TAKE` | Corta el take en el TC actual e inserta cabecera + TC. |
| Sólo TC / Replace TC / Off | `F2` | Cicla `SOLO TC → REPLACE TC → OFF`. |
| Insertar TC corto | `.` (numpad) | Inserta `(SS)` o `(MM:SS)`. |
| Subtítulos: añadir TC | `F3` | Añade TC IN/OUT. |
| Repautado desde aquí | `Ctrl+F` | Reajusta desde el cursor hasta el final. |
| Recuperar auto-guardado | `Ctrl+R` | Abre la lista de backups. |
| Arreglar `*` | `F9` | Envuelve el nombre seleccionado en asteriscos. |
| Copiar personaje sin cortar | `F7` | Copia `*PERSONAJE*` + TAB. |
| Cortar take + último personaje | `F8` | Corta e inserta el último personaje. |
| Cortar take + personaje + CA-SE | `F4` | Como F8 + cambio de secuencia. |
| Cambio de secuencia | `F12` | Inserta `--[CA-SE]--`. |
| Sustituir por `/(TC)` | `F1` | Narrador/documental. |
| Ir a TC seleccionado | `F11` | Mueve la imagen al TC seleccionado. |
| Insertar macro 1-4 | `Ctrl+F1`…`Ctrl+F4` | Inserta macro configurada. **[M]** |

**Formato [M][C]:**

- `Arial (12)`, `Courier New (10)`.
- Negrita `Ctrl+J`, Subrayado `Ctrl+S`, Tachado `Ctrl+D`, Cursiva `Ctrl+L`, Eliminar formato `Ctrl+K`.
- Poner 1ª mayúscula (`Aaa Aaa`), poner todo minúscula (`aaa aaa`).
- Alinear izquierda, centrar, derecha.
- Resaltar con color `Ctrl+T`; amarillo `Ctrl+W`; cyan `Ctrl+Y`.
- Esconder texto eliminado `Ctrl+H` (experimental). El texto oculto se muestra con un recuadro rojo “TEXTO ESCONDIDO” en la esquina superior izquierda; al pulsarlo vuelve a mostrarse.

**Buscar/Reemplazar [M][C]:**

- Campo “Palabra a Buscar” y “Reemplazar Con”.
- Opciones `+ Tab` (reemplaza y añade tabulador), `+ Sup` (reemplaza y elimina el primer carácter inmediato), `color` (reemplaza con color de fondo en todo el documento).
- Botones: Buscar Siguiente, Reemplazar, Reemplazar Todo.

**Recuento de texto nuevo según color [M]:**

- Detecta texto añadido en color distinto de negro (rojo, azul o verde).
- Genera un listado con el personaje y los takes nuevos que incluyen correcciones de ese color.
- En v2 se implementará como informe filtrable y exportable.

### 2.10 Backups del texto

**[M]** MR2 no tiene autoguardado del documento, pero crea copias automáticas:

- Carpeta: `Backups` dentro de la carpeta del proyecto.
- Intervalo por defecto: **300 s** (5 min), configurable en Opciones.
- Nombre: `aa_mm_dd – hh_mm_ss (código interno –código interno).bak`.
- **[C]** En la práctica se observan nombres como `18_08_17 - 12_30_27.bak`; los códigos internos pueden faltar.
- Al recuperar (`Ctrl+R`) se muestra una lista; al seleccionar un backup se ve el texto y la imagen en el punto exacto, además de fecha y hora.
- “Recuperar este fichero” restaura la copia.
- Pérdida máxima estimada: el intervalo configurado (5 min por defecto).

**PAUTA v2 [P]:** mantiene el formato y la carpeta legacy, y añade historial versionado con diffs y recuperación ante cierre inesperado, sin sustituir el flujo clásico.

### 2.11 Reglas de compatibilidad del parser

1. **Nunca perder texto:** cualquier línea no reconocida se conserva como texto literal y se escribe de vuelta.
2. **Nunca reinterpretar un TC dudoso:** si una línea parece TC pero no cumple el formato, se conserva y se avisa.
3. **Preservar tabuladores y espacios** en nombres y marcas; son significativos para la lectura del actor y para la compatibilidad.
4. **Preservar el orden de líneas**; la renumeración solo cambia `TAKE #n`.
5. **Aceptar `LF` y `CRLF`**; escribir el estilo original.
6. **Aceptar BOM UTF-8** al importar; detectar encoding por heurística y permitir al usuario elegir CP1252/UTF-8.
7. **RTF:** conservar runs de formato, colores, tabulaciones, texto oculto y saltos; no convertir a texto plano salvo que el usuario ejecute “Forzar restaurar”.
8. **Límites:** avisar si un nombre supera 20 caracteres (o 15 recomendados) sin bloquear la lectura.
9. **Idempotencia:** leer → escribir sin cambios debe producir el mismo contenido lógico y, en modo byte-compatible, los mismos bytes.

---

## 3. Pantalla de texto/imagen: menús y funciones

La pantalla principal combina editor de guión, reproductor de vídeo, barra de proyecto, teclado numérico en pantalla y botonera de acciones.

### 3.1 Menú Proyecto

**[M][C]**

| Función | Atajo | Especificación |
|---|---|---|
| Nuevo | `Ctrl+N` | Crea un proyecto nuevo. |
| Abrir | `Ctrl+A` | Abre un proyecto existente. |
| Guardar | `Ctrl+G` | Guarda el proyecto actual. |
| Cerrar | — | Cierra el proyecto actual. |
| Imprimir | `Ctrl+P` | Imprime el proyecto abierto. |
| Añadir nuevo texto al final del documento | — | Añade texto al final; por defecto cambia la fuente a Arial salvo que la opción “No cambiar el tipo de letra a Arial” esté activa. |
| Información del proyecto | `Ctrl+U` | Ventana con nombre, ruta del texto y ruta de la imagen. Al hacer clic copia al portapapeles la ruta de la imagen. |
| Exportar Subtítulos en XLM (Excel) | — | Exporta los subtítulos creados con F3. |
| Exportar subtítulos en SRT | — | Exporta subtítulos en `.srt`. |
| Exportar texto (Microsoft Office) | — | Exporta DOC/DOCX/RTF si Word está instalado. |
| Salir | `Ctrl+Q` | Cierra el programa. |

**Exportar texto a Microsoft Office [M][C]:**

- Detecta la versión de Word instalada (o permite exportar sin ella en v2).
- Formatos: `doc`, `docx`, `rtf`.
- Cabecera de página: **Vacío**, **Texto** o **Código de barras**.
- Si es texto, se configura en Opciones: texto, font y tamaño.
- Si es código de barras, se puede **mantener el código anterior** o generar uno nuevo.
- Código de barras: `AAMMDDHHMMSS-RRR` (ej. `190121192900-123`); requiere la fuente de código de barras instalada.
- Opción “Con asteriscos”: exporta el texto de cabecera entre asteriscos.
- Opción “Añade número páginas (inferior derecha)”.
- El diálogo avisa: “ANTES DE EXPORTAR SE GUARDARÁ EL TEXTO”.

**Exportación de subtítulos [M][C]:**

- XLM: TC IN, TC OUT, original, traducción.
- SRT: una línea por subtítulo, un solo idioma.
- Solo se exportan los “personajes” de la lista exacta configurada.
- Nombres observados: `<proyecto> SUBTITULOS(XLM).xlm` y `<proyecto> SUBTITULOS (SRT).srt`.

### 3.2 Menú Edición

**[M][C]**

- Copiar `Ctrl+C`, Cortar `Ctrl+X`, Pegar `Ctrl+V`, Deshacer `Ctrl+Z`.
- Seleccionar todo `Ctrl+E`.
- **MACROS:** `Ctrl+F1` a `Ctrl+F4` insertan las macros configuradas en Opciones. El menú muestra el texto de cada macro y su atajo.
- Buscar/Reemplazar `Ctrl+B`.

Las macros por defecto son:

| Atajo | Texto | + TAB |
|---|---|---|
| `Ctrl+F1` | `*AMBIENTE*` | Sí |
| `Ctrl+F2` | `*VO*` | Sí |
| `Ctrl+F3` | `**` | Sí |
| `Ctrl+F4` | `**` | Sí |

**[A]** El archivo `macros` confirma estos cuatro pares y el flag `1` (= añadir tabulador). **[C]** La etiqueta de Opciones puede mostrar `Ctrl+Shi+F1`; el manual y el menú usan `Ctrl+F1`. PAUTA mantiene `Ctrl+F1` como atajo funcional.

### 3.3 Menú Edición / Buscar-Reemplazar

**[M][C]**

- **Color:** reemplaza el texto buscado con un color de fondo en todo el documento.
- **+ Tab:** reemplaza por el nuevo texto y añade un tabulador detrás.
- **+ Sup:** reemplaza por el nuevo texto y elimina el primer carácter inmediato.
- **Buscar Siguiente:** selecciona la siguiente coincidencia.
- **Reemplazar:** reemplaza la coincidencia actual.
- **Reemplazar Todo:** reemplaza todas las coincidencias del documento.

En v2 se conserva este diálogo y se añade búsqueda instantánea (capítulo 9.3).

### 3.4 Menú Formato

**[M][C]**

| Función | Atajo | Efecto |
|---|---|---|
| Arial (12) | — | Fuente base del guión. |
| Courier New (10) | — | Fuente monoespaciada. |
| Negrita | `Ctrl+J` | — |
| Subrayado | `Ctrl+S` | — |
| Tachado | `Ctrl+D` | — |
| Cursiva | `Ctrl+L` | — |
| Eliminar formato | `Ctrl+K` | Deja el texto sin formato. |
| Poner 1ª Mayúscula (Aaa Aaa) | — | Primera letra de cada palabra en mayúscula, resto minúscula. |
| Poner todo minúscula (aaa aaa) | — | Todo el texto en minúsculas. |
| Alinear izquierda / centrar / derecha | — | Alineación del texto seleccionado. |
| Resaltar texto con color | `Ctrl+T` | Color elegido. |
| Resaltar amarillo | `Ctrl+W` | — |
| Resaltar cyan | `Ctrl+Y` | — |
| Esconder Texto Eliminado | `Ctrl+H` | Experimental; oculta el texto tachado de Word. |

**Texto oculto [M][C]:** al ocultar, aparece un recuadro rojo “TEXTO ESCONDIDO” en la esquina superior izquierda. Al pulsarlo se vuelve a mostrar. PAUTA debe preservar el texto oculto en RTF y no perderlo al guardar.

### 3.5 Menú Comandos Especiales

**[M][C]**

| Función | Atajo | Especificación |
|---|---|---|
| Forzar restaurar texto con errores (perdiendo el formato) | — | Limpia espacios, tabulaciones, fuente y tamaño; deja Arial 12, 60 caracteres/línea, sangría correcta. |
| Eliminar líneas vacías del texto | — | Elimina líneas vacías para ahorrar papel. |
| Reparar/Insertar `*` | — | Añade asteriscos cuando el formato es `PERSONAJE<TAB>Texto`. |
| Pautado Automático Adaptativo | — | Abre el diálogo de parámetros y genera takes. |
| Re-Pautado automático de aquí al final | `Ctrl+F` | Reajusta desde el cursor hasta el final con los últimos parámetros. |
| Pautado por personaje | — | Corta el take cada vez que acaba la intervención de un personaje. |
| Recuperar texto Auto-Guardado | `Ctrl+R` | Lista de backups con texto e imagen en el punto guardado. |
| Arreglar `*` en texto seleccionado | `F9` | Envuelve el nombre seleccionado. |
| Copiar personaje SIN cortar take | `F7` | Copia nombre + asteriscos + TAB. |
| Cortar take insertando último personaje | `F8` | Corta y pega el último personaje en línea nueva. |
| Cortar take insertando último personaje + cambio de secuencia | `F4` | Como F8 + `--[CA-SE]--`. |
| Cambio de secuencia | `F12` | Inserta `--[CA-SE]--`. |
| Sustituir hasta el siguiente personaje por `/(TC)` | `F1` | Documentales/narrador. |
| Situar Imagen en TC seleccionado | `F11` | Mueve el vídeo al TC seleccionado. |
| Recuento de texto nuevo según color en guión | — | Lista personajes/takes con correcciones de color. |
| Botón `0` sólo inserta TC (sin cortar take) | `F2` | Modos `PEGAR TAKE` (off), `REPLACE TC` y `SOLO TC`. El manual describe el ciclo como `SOLO TC → REPLACE TC → OFF`, pero también como `PEGAR TAKE → REPLACE TC → SOLO TC`; PAUTA implementa los tres modos y muestra el nombre activo en la tecla `0`. **[M][C]** |
| SUBTÍTULOS: Añadir TC | `F3` | Añade TC IN/OUT. |

#### 3.5.1 Pautado Automático Adaptativo

**[M][C]** Antes de abrir el diálogo:

> “Para generar un pautado automático, el texto NO puede contener ningún take. Adicionalmente se forzará reparar el texto y se intentarán ‘generar/reparar’ los asteriscos.”

Requisito mínimo: `PERSONAJE<TAB>Texto`.

Parámetros del diálogo:

| Parámetro | Valor de ejemplo | Regla |
|---|---|---|
| **Longitud del take** (“Cortar cada”) | 9 líneas | Número de líneas por take. |
| **Máximas líneas por personaje** | 5 | Si está marcado, un solo personaje no supera ese número de líneas. |
| **Respeta estos caracteres antes de cortar el take** | `.,;()/\?¿!¡…` | Si está marcado, corta después de uno de esos caracteres; si no, corta al final de la línea. |
| **Corte Tolerante/Generoso** | activo | Permite desviarse de la longitud objetivo. |
| **Cortar en línea anterior si la siguiente tiene más de X caracteres** | 45 | Si la siguiente línea es muy larga, corta antes. |
| **Cortar una línea más si la siguiente tiene menos de X caracteres** | 20 | Si la siguiente línea es muy corta, añade una línea. |

Resultados mostrados:

- Líneas añadidas.
- Líneas descontadas.
- Líneas totales.
- Takes totales.

Configuraciones guardadas:

- 3 presets (`Config 1`, `Config 2`, `Config 3`).
- “Guardar esta configuración”.
- “Valores por defecto” / “Presets por defecto”.
- “Pautado Adaptativo” ejecuta.
- “Recupera Texto Original” vuelve al texto previo.
- “Volver y trabajar con este texto” incorpora el resultado.
- “Cancelar” cierra sin cambios.

**Algoritmo mínimo [P/I]:**

1. Reparar asteriscos y normalizar tabulaciones.
2. Recorrer líneas de personaje/texto.
3. Agrupar hasta `longitudTake`.
4. Si `maxLineasPorPersonaje` está activo, cerrar antes de superar el máximo de un personaje.
5. Si `respetarCaracteres` está activo, buscar el último carácter permitido antes del límite.
6. Aplicar tolerancia: si la siguiente línea supera `X`, cortar antes; si es menor que `Y`, añadir una línea.
7. Insertar cabeceras `TAKE #n` y TC vacío/estimado según el flujo.
8. Dejar el cursor en el siguiente take para introducir TC con `0`/F2.

#### 3.5.2 Re-Pautado y Pautado por personaje

- **Re-Pautado (`Ctrl+F`):** el cursor debe estar en la línea vacía justo después del nuevo TC. Reajusta desde ahí al final con los últimos parámetros, deja el cursor en el siguiente punto de TC y activa F2 “SÓLO TC”. **[M]**
- **Pautado por personaje:** corta cada vez que termina la intervención de un personaje; deja un take por intervención. Es prerrequisito del Reparto Automático de Documentales. **[M]**

### 3.6 Menú Vídeo

**[M]**

- **Cargar imagen de vídeo:** `Ctrl+I`; selecciona un archivo de vídeo.
- **Eliminar imagen del proyecto:** desvincula la imagen seleccionada.
- Formatos: los que soporten los códecs instalados (K-Lite Codec Pack en Windows). PAUTA usará decodificación propia (FFmpeg/libmpv) y no dependerá de códecs del sistema.

### 3.7 Menú Ayuda

**[M]**

- Instalar Codecs Video (K-Lite Code Pack Standard, gratuito) — en v2 se sustituye por un aviso de que no son necesarios.
- Manual MR2-Dubbing (PDF).
- Visitar página web MR2 (`http://mr2.es`).
- En v2: ayuda contextual, buscador de funciones y “¿Qué es esto?”.

### 3.8 Menú Ajuste (plugin)

**[M]** El menú Ajuste solo aparece si se activa **Opciones → PLUGIN Ajuste**. Es un producto separado en MR2; PAUTA lo integrará como módulo activable.

Funciones:

- Añadir directamente al guión el texto seleccionado.
- Macros de ajuste: `Ctrl+F1`…`Ctrl+F12` y `Mayúsculas+F1`…`Mayúsculas+F12`.
- Desplegable con botón derecho del ratón sobre el guión.
- Recuadros grises `Ctr+F1`…`Ctr+F12` y `Shi+F1`…`Shi+F12`.
- **2 bancos** (`Banco 1` y `Banco 2`), **22 atajos por banco**, **44 en total**. Cada atajo puede contener cualquier texto.
- Casilla a la derecha del texto: si se marca, al pulsar el atajo se inserta **personaje + TAB** y el cursor queda listo para escribir.
- El texto de los atajos se edita en la ventana de Ajustes y se guarda con el botón “guardar” del banco activo.
- Botón **RTF:** abre una ventana flotante para pegar el texto original; se puede arrastrar un `.rtf` a la ventana.
- Botón **FIJO:** mantiene la ventana siempre encima; se puede mover, redimensionar, ocultar con “X” y reabrir con RTF, menú Ajuste → “Abrir nueva ventana RTF” o clic derecho.
- **Loop Mode:** al activar Ajuste, la ventana de teclado convierte `7` y `9` en inicio/fin de bucle; `8` sale del loop o `PLAY` (tecla 2) continúa. Repite un fragmento para ajustar el texto mientras se reproduce.

**Estructura de los bancos:** ver 7.2. **[A]**

### 3.9 Teclado numérico y botonera

**[M][C]**

| Tecla | Función normal | En Loop Mode / con opción de volumen |
|---|---|---|
| `0` | Corta el take / inserta cabecera + TC. | — |
| `1` | Retrocede 5 s (configurable). | — |
| `2` | Play. | Play/Pause si “Play y Pause siempre con tecla 2”. |
| `3` | Avanza 5 s (configurable). | — |
| `4` | Retrocede 5 min (configurable). | — |
| `5` | Pausa. | — |
| `6` | Avanza 5 min (configurable). | — |
| `7` | Ralentiza un paso / baja volumen / inicio de loop. | Baja volumen. |
| `8` | Velocidad normal / sale del loop. | Mute/desmute. |
| `9` | Acelera un paso / sube volumen / fin de loop. | Sube volumen. |
| `.` | Inserta TC entre paréntesis: `(SS)` o `(MM:SS)`. | — |

**Botonera [M][C]:**

- Ancho de línea: 60 caracteres por línea (único valor accesible en legacy).
- Canales de audio: audio 1 = izquierdo, audio 2 = derecho.
- Proporción de imagen: original o llenar pantalla.
- Vídeo en la misma pantalla o ventana extra.
- Mostrar/ocultar comandos.
- Mostrar/ocultar opciones.
- Sincronizar TC / Offset.
- **Contar Takes:** cuenta takes y rollos.
- **Insertar Take.**
- **Insertar Rollo nuevo.**
- **Crear Gráfico.**
- **Ver Gráfico guardado** (solo si existe uno guardado del proyecto).
- Alternar “Añadir minutos y segundos” vs “solo segundos” para la tecla `.`.

### 3.10 Opciones

**[M][C][A]** La ventana de Opciones se guarda con **Guardar Configuración**. El texto del manual solo confirma como valores de fábrica 5 s, 5 min, 300 s de backup y 49 líneas de gráfico. El resto de la tabla refleja la **captura de ejemplo** del manual; la configuración real del usuario vive en `settings` y puede diferir. Cuando `settings` discrepa, se indica.

| Opción | Valor observado | Efecto |
|---|---:|---|
| Avance/retroceso en segundos (teclas 1 y 3) | 5 | Segundos de salto. |
| Avance/retroceso en minutos (teclas 4 y 6) | 5 | Minutos de salto. |
| Crear un Backup cada (seg) | 300 | Intervalo de copia en `Backups`. |
| Líneas en gráfico | 49 | Filas por página del gráfico; si hay más personajes, se añaden filas. |
| Ruta MR2 | vacío / `-` | Carpeta por defecto de proyectos. |
| Ruta Video | vacío / `-` | Carpeta por defecto de imágenes. |
| Ruta Conv | vacío / `-` | Carpeta por defecto de convocatorias; si está vacía, `CONVOCATORIAS` dentro del proyecto. |
| Actores | vacío / `-` | Ruta de `Actores.txt`. |
| Web | `http://mr2.es` | URL de ayuda. |
| Asociar extensión `.mr2` | — | Asocia proyectos al programa (Windows). |
| Des-asociar extensión `.mr2` | — | Elimina la asociación. |
| Compatibilidad con Gráfico vertical | Sí | Imprime gráficos y `Cast` en vertical. |
| PLUGIN Lhex | No | Exporta MIDI con markers de takes para Pro Tools. |
| PLUGIN Ajuste | No | Activa el módulo Ajuste. |
| Exportar CSV (compatibilidad TESI) | No | Exporta takes con TC de entrada/salida para TESI. |
| No dejar espacios al cortar el take | Sí | No crea línea vacía de separación al cortar. |
| Dejar el take arriba después de cortarlo | Sí | Mantiene el take cortado arriba y desplaza la vista hacia el texto siguiente. |
| Sumar líneas tras cortar el take | Sí, `8` | Añade N líneas al recuadro y deja el cursor listo para cortar de nuevo. |
| No cambiar el tipo de letra a Arial | No | Al añadir texto al final, conserva la fuente. |
| En Estadillo contar Líneas por personaje | No (deshabilitado) | En desarrollo en legacy. |
| Usar teclas 7-8-9 para el volumen | Sí | Sustituye velocidad por volumen/mute. |
| F11 + PLAY | No | Si se marca, tras ir al TC con F11 hace Play; si no, queda en pausa. |
| Añadir ceros en recuento de takes (00x) | Sí | Alinea recuentos: `002`, `022`, `222`. |
| Nº Takes x hora | 10 | Media para estimar tiempo de doblaje. |
| Nº Takes x hora (Banda Aparte) | 22 (captura) / 30 (`settings`) | Media si los actores graban en banda aparte. |
| Ralentizar arranque con imágenes en red | No | Evita cuelgues con vídeo en red lenta. |
| Play y Pause siempre con tecla 2 | No | La tecla 2 alterna play/pausa. |
| Ocultar mensajes de aviso (no recomendado) | Sí (captura) | Solo muestra errores; no recomendado. |
| Personajes de 35 caracteres (no recomendado) | No | Amplía el límite de 20 a 35. |
| Calidad de impresión por defecto | Alta (3) | Calidad de gráficos. |
| Macros para añadir personajes | Ver `macros` | 4 macros + casilla `+ TAB`. |
| F3 (Subtítulos) | Lista por defecto | Nombres exactos que se exportan como subtítulos. |
| Export Office Word | Ver 7.1 | Texto/font/tamaño, barcode, asteriscos, números de página. |

**Defaults de archivo `settings`:** el archivo de ejemplo usa `10` y `30` takes/hora; la captura del manual muestra `10` y `22`. Los valores son configurables y no deben considerarse normativos más allá del archivo del usuario. **[A][C]** La captura también muestra `Exportar CSV` desmarcado, `F11 + PLAY` desmarcado y `Sumar líneas tras cortar el take` marcado con `8`; no se deben tomar como defaults universales.

**[?]** La semántica exacta del campo numérico `8` de “Sumar líneas tras cortar el take” no está explicada en el manual; PAUTA la tratará como “número de líneas a sumar/contar tras el corte” y la validará con una muestra real.

#### 3.10.1 Opciones con efecto en exportación o integración

| Opción | Efecto | Destino |
|---|---|---|
| **PLUGIN Lhex** | Exporta un MIDI con markers por take para arrastrar a Pro Tools. | Archivo MIDI del proyecto. **[M]** |
| **Exportar CSV (compatibilidad TESI)** | Exporta takes con TC de entrada y salida. | CSV para TESI. **[M]** |
| **Export Office Word** | Cabecera vacía, texto o código de barras; fuente, tamaño, asteriscos, números de página. | DOC/DOCX/RTF. **[M][C]** |
| **Compatibilidad con Gráfico vertical** | Imprime gráfico y `Cast` en vertical; habilita `Pos`. | Impresión/exportación. **[M]** |
| **Exportar estadillos + Takes X Actor** | Genera XLM con estadillo y recuento por actor. | Carpeta del proyecto. **[M]** |

**Nota [P]:** Lhex y TESI se mantienen como adaptadores opcionales; el núcleo no depende de Pro Tools ni de hardware TESI.

### 3.11 Barra de proyecto

**[M][C]** En la cabecera, encima del vídeo:

- Estado del proyecto: `GUARDADO` / `NO GUARDADO`.
- Estado de sincronía: `SINCRO OK` / `NO SINCRO`.
- **TC del programa** (`HH:MM:SS` en la barra; frames aparte).
- **Fotogramas de la imagen**: fps (`29.97 fps`) e indicador `Drop FR`. Si la imagen es 29.97, se puede pulsar para cambiar drop/no-drop. **[C]**
- Velocidad de reproducción.
- Barra de posición del vídeo; clic para desplazar.
- En v2 se añade waveform y marcadores, sin eliminar estos indicadores.

### 3.12 Ajustar sincronía TC con imagen

**[M][C]**

1. Pulsar el botón **Syncro / TC**.
2. Aparece un cuadro rojo sobre el TC con un campo para introducir el TC del vídeo y un botón **SET**.
3. Copiar el TC quemado en la imagen (ej. `08:00:12:16`).
4. Pulsar **SET**.
5. El cuadro desaparece y el TC del programa queda sincronizado con el vídeo.

Reglas:

- Acepta `HH:MM:SS:FF` y `HH:MM:SS`.
- La captura muestra un control `<0>` junto al campo de TC; el manual no explica su función. Podría ser un ajuste de frames, un indicador de drop-frame o un reset a cero. PAUTA lo reproduce como control de ajuste y documenta la incógnita. **[C][?]**
- La sincronía se guarda en el proyecto.
- Si el vídeo no tiene TC quemado, se puede introducir manualmente.

### 3.13 Resincronizar TC (cambio de código) / Offset

**[M][C]** Es distinto de la sincronía con imagen: aquí se cambian los TC **del texto**.

Flujo:

1. Pulsar **Resincronizar TC (cambio de código)**.
2. Indicar **primer take** (mínimo 1).
3. Indicar **último take** (máximo N).
4. Pulsar **Seguir**; se muestra el TC actual del primer take.
5. Introducir el **nuevo TC** para el primer take.
6. Pulsar **Cambiar TC**.

Cálculo:

```text
offset = nuevo_tc_primer_take - tc_actual_primer_take
para cada take i del rango:
    nuevo_tc_i = tc_actual_i + offset
```

Reglas:

- El offset se aplica a todos los takes consecutivos del rango, conservando diferencias relativas.
- Se puede cambiar todo el texto usando `1..N`.
- Acepta offset positivo y negativo; si el resultado es anterior a `00:00:00:00`, se avisa y se pide confirmación (o se recorta a cero en modo legacy).
- Maneja rollover de 24 h.
- **[?]** El manual no precisa si también se desplazan los TC cortos `(SS)`/`(MM:SS)` ni los TC de subtítulos. PAUTA, por defecto, desplaza **solo cabeceras de take**; ofrece una casilla “incluir TC inline y subtítulos” para quien lo necesite. Se validará contra MR2.
- El framerate y drop-frame del proyecto determinan la aritmética. Ver 9.2 y 11.

---

## 4. El Gráfico

### 4.1 Creación y pantalla de trabajo

**[M][C]**

1. Pulsar **CREAR GRÁFICO**.
2. Aparece “Gráfico en proceso: <proyecto>” con barra de progreso.
3. Se abre la **pantalla de trabajo del gráfico**.

La pantalla de trabajo muestra una tabla por personajes con columnas:

| Columna | Función |
|---|---|
| **Personaje** | Nombre del personaje. |
| **Total** (`TotTk`) | Total de takes; al pulsar ordena de mayor a menor. |
| **Actor** | Actor asignado (desde la base de actores). |
| **BD** | Acceso a la base de datos de actores. |
| **Color** | Muestra/asigna el color del personaje; abre la paleta `COLOR SELECCIONADO`. |
| **Forzar** | Fuerza la inclusión del personaje en el gráfico aunque no tenga líneas. |
| **Pos.** | Orden del personaje en el gráfico vertical (solo compatibilidad vertical). |

Controles:

- **Gestionar Gráficos** / **Imprimir** / **Bases de Datos** en la barra superior del gráfico.
- **Todos:** fuerza todos los colores asignados a los personajes.
- **Actualizar todos:** recuenta los takes de cada personaje.
- **Actualizar ahora:** actualiza los nombres de actores en el gráfico.
- **Personajes:** vuelve a la pantalla de trabajo (tabla de personajes).
- **Pag1, Pag2…:** pestañas de página del gráfico (49 líneas por defecto).
- **Color seleccionado:** paleta de 24 colores legacy (azul, rojo, amarillo, verde, naranja, cyan, magenta, violeta, granate, verde oscuro, azul marino, oliva, plata, rosa, marrón, negro…). Se aplica a **todos** los takes del personaje. Banner azul `COLOR SELECCIONADO` con los swatches y botón de cierre.
- **Recuento:** recuento de takes por colores, por personaje y por actor, con Copiar/Imprimir.
- **Iniciar recuento de Takes por colores:** abre el Estadillo.
- **Exportar Estadillos + Takes X Actor:** si está marcado antes del recuento, exporta un XLM con el estadillo y el recuento de takes por actor en la carpeta del proyecto.

### 4.2 Pantalla del gráfico

**[M][C]** Es una cuadrícula:

- Filas: personajes.
- Columnas: takes (una columna estrecha por take).
- Una intervención normal se pinta como **bloque sólido del color del personaje**; la `X` puede quedar oculta por el color. Las marcas especiales `ST / VO / R / S / O` se muestran como código sobre el bloque.
- Totales por página, por actor y por personaje; fila de totales al pie.
- Al lado de cada personaje hay un selector `X / ST / VO / R / S / O` y `Ninguno`.

Significado de las marcas:

| Marca | Significado | ¿Cuenta para el actor? |
|---|---|---|
| **X** | Intervención normal | Sí |
| **ST** | Take en el soundtrack | No |
| **VO** | Take de la versión original | No |
| **R** | Take que se repica | No |
| **S** | Take que se subtitula | No |
| **O** | Otra marca visual | Sí |

Flujo para cambiar una `X`:

1. Seleccionar la opción deseada (`ST`, `VO`, `R`, `S`, `O`).
2. Hacer clic en la `X` que se quiere cambiar.
3. Seleccionar `Ninguno` para volver a trabajar con la `X`.

Para volver a dejar la `X`:

1. Seleccionar la opción actual.
2. Hacer clic en la marca.
3. Seleccionar `Ninguno`.

**Totales solo la primera vez [M]:** la opción “Deja Totales sólo la 1a vez que aparece el personaje” oculta los totales en el resto de páginas del gráfico.

**Compatibilidad vertical [M]:** imprime el gráfico y el `Cast` en formato vertical; el campo `Pos` define el orden.

### 4.3 Menú Edición del Gráfico (`Gestión Gráficos`)

**[M][C]** El texto del manual lo llama “Menú Edición”; la captura de pantalla muestra la etiqueta **Gestión Gráficos**. PAUTA conserva la etiqueta visible de la captura y ofrece “Edición” como alias en la ayuda.

| Función | Especificación |
|---|---|
| Abrir gráfico | Abre el gráfico guardado previamente, si existe. |
| Guardar gráfico | Guarda el gráfico actual. |
| Colorear personajes en texto con colores del gráfico [COLOR DE FONDO] | Colorea el fondo del nombre del personaje. En RTF abierto con Word, el naranja se ve rojo. |
| Colorear personajes en texto con colores del gráfico (Compatible) [COLOR TEXTO] | Colorea el texto del nombre; todos los colores se ven bien en Word. |
| Colorear personajes en texto con colores del gráfico (Compatible) [MIXTO - Naranja] | Fondo para todos menos naranja; el naranja se colorea como texto. |
| Borrar color de personajes en el texto | Elimina la coloración aplicada. **[C]** |
| Deja Totales sólo la 1a vez que aparece el personaje | Oculta totales repetidos. |
| Reparto Automático Documentales (Experimental / Beta) | Abre el reparto automático de actores. |
| Exportar texto de UN solo personaje | Genera un RTF con las apariciones de un personaje. |
| Exportar | Exporta el gráfico a XLM; ofrece convertir a XLS si Excel está instalado. |

**Exportar texto de un solo personaje [M][C]:**

- Ventana con lista de personajes y total de takes a la derecha.
- Al seleccionar un personaje, se muestra a la izquierda el guión con sus takes y texto.
- El RTF generado empieza con `Proyecto: <proyecto>` y `TAKES DE: <personaje>`, seguido de los takes con ese personaje. **[C]**
- Botón **EXPORTAR TEXTO**.
- Archivo: `(nombre personaje TAKES) - nombre del proyecto.rtf` en la carpeta del proyecto.

**Exportar gráfico [M][C]:**

- Archivo: `(nombre del proyecto) GRAFICO Excel(XLM).xlm`.
- La captura muestra una hoja `RECUENTO TAKES POR ACTOR <PROYECTO>` con columnas `ACTOR`, `TKS TOT`, `PERSONAJES`; los personajes se separan con `|`. **[C]**
- Tras exportar, pregunta si se quiere convertir a XLS compatible; requiere Excel instalado.
- En v2: exportación nativa `.xlsx` y `.csv`, manteniendo el nombre legacy como opción.

### 4.4 Reparto Automático de Documentales

**[M][C]** Es experimental/beta en MR2.

Requisito: haber ejecutado **Pautado por personaje**, de modo que hay un take por intervención.

Ventana:

- Lista izquierda: personajes, con quién coinciden y número de coincidencias.
- Lista derecha: reparto propuesto `Actor-01`, `Actor-02`, etc.
- Recuadro gris inferior: número mínimo de actores necesarios.
- Botón **Reparto Automático**.
- Botón **Imprimir** / **Imprime >>**.

Reglas:

- Ningún actor debe responderse a sí mismo.
- Se busca el mínimo número de actores.
- El narrador suele coincidir con casi todos; se puede des-seleccionar pulsando su nombre (se marca en rojo) para no repartirlo.
- También se pueden excluir mujeres/niños si el documental solo tiene hombres.
- Al repartir, hay que contar aparte los personajes excluidos (narrador, mujer, niño…).

En v2 se implementará como algoritmo de coloring/grafo con explicación del resultado y edición manual.

### 4.5 Menú Imprimir

**[M][C]**

- **Imprimir Gráfico:** gráfico de cuadrícula.
- **Imprimir Estadillo:** estadillo directo, sin exportar.
- **Imprimir Gráfico (Compatibilidad Vertical):** solo si la opción vertical está activa.
- **Imprimir Cast (Compatibilidad Vertical):** `Cast` del gráfico.
- **Exportar Cast:** exporta el `Cast` a la carpeta del proyecto.

### 4.6 Bases de Datos

**[M][C]**

- **Cargar base de datos de actores:** selecciona `Actores.txt`; también se puede fijar la ruta por defecto en Opciones.
- **SERIES:**
  - Cargar lista de actores (series).
  - Guardar/Actualizar lista actual de actores (series).
  - Editar/Consultar lista de actores (series).
  - Guardar como → lista actual de actores (series).

En v2, además de `Actores.txt`, se podrá importar CSV/XLSX y mantener listas por serie/proyecto, sin romper el formato de una línea por actor.

### 4.7 Estadillo

**[M][C]** “Iniciar recuento de Takes por colores” genera:

1. Takes por colores.
2. Takes por personajes y por colores.
3. Takes por personaje y actor.
4. Takes por actor.
5. Takes por rollos (si existen).
6. Estadillo (personajes / takes totales / actor).
7. Estadillo por bobinas (si existe).
8. Tiempo estimado de doblar el proyecto.
9. Líneas por personaje (en desarrollo).
10. El estadillo.

**Tiempo estimado [M][C]:** usa `Nº Takes x hora` y `Nº Takes x hora (Banda Aparte)` de Opciones y muestra **dos estimaciones separadas**:

```text
tiempo_normal       = takes_totales / takesPorHora
tiempo_banda_aparte = takes_banda_aparte / takesPorHoraBandaAparte
```

La captura del manual muestra `197 / 15 = 13 h 8 min` y `481 / 35 = 13 h 45 min`. No se suman en la captura: son escenarios alternativos (todo en sala normal vs. todo en banda aparte). PAUTA las muestra separadas y ofrece un total combinado opcional. El redondeo es al minuto; la fórmula exacta de MR2 se validará con una muestra real. **[?]**

**Exportar estadillos [M][C]:** si “Exportar estadillos + Takes X Actor” está marcado antes del recuento, se genera un XLM en la carpeta del proyecto con el estadillo y el recuento de takes por actor.

#### 4.7.1 Anatomía del Estadillo

**[M][I]** Las secciones 1-10 anteriores se materializan en tablas con estas columnas mínimas:

| Sección | Columnas mínimas |
|---|---|
| Takes por colores | Color, Takes, Porcentaje. |
| Takes por personajes y colores | Personaje, Color, Takes. |
| Takes por personaje y actor | Personaje, Actor, Takes. |
| Takes por actor | Actor, Takes, Personajes. |
| Takes por rollos | Rollo, Takes, Personajes. |
| Estadillo | Personaje, Takes totales, Actor. |
| Estadillo por bobinas | Bobina/Rollo, Personaje, Actor, Takes. |
| Tiempo estimado | Takes normales, Takes banda aparte, Takes/hora, Horas estimadas. |
| Líneas por personaje | Personaje, Líneas, Takes. |
| El estadillo | Personaje, Takes, Actor, observaciones. |

**Regla [P]:** el orden y los encabezados exactos pueden variar con la versión; PAUTA conserva las columnas confirmadas, añade las que falten sin eliminar las legacy y permite exportar a XLSX/CSV además de XLM.

### 4.8 Reglas de cómputo del gráfico

1. El gráfico se construye a partir de las cabeceras de take y las líneas de personaje.
2. Cada personaje cuenta como máximo **un take por bloque**.
3. `ST`, `VO`, `R`, `S` restan el take al actor; `O` no.
4. Los totales por color se basan en el color asignado al personaje.
5. Los totales por rollo/bobina se basan en los marcadores de rollo.
6. Si hay más personajes que líneas de página, se añaden filas; no se pierde ningún personaje. **[M]**
7. El orden `TotTk` es descendente por total de takes. **[M]**
8. El gráfico guardado se puede reabrir sin recalcular; “Actualizar todos” lo recalcula.

### 4.9 Ergonomía verificada en capturas reales (MR2 Dubbing v3)

**Fuente:** `_referencia_original/videos_mr2/frames/` (509 frames extraídos cada 4 s de los 9 vídeos oficiales de mr2.es). Esta sección fija los detalles observados que complementan al manual y sirve de criterio para el perfil Classic.

#### 4.9.1 Ventana principal y proporciones

Evidencia: `Mr2-Dubbing Video Principal [9CHOleyhvb0]/frame_012..020.jpg` (624×480), `MR2-Dubbing Plugin Ajuste.../frame_006.jpg` (1920×1080).

- Vídeo + consola a la izquierda, guion a la derecha. En 1911 px, el guion comienza en x≈1310: **68,5 % / 31,5 %**.
- La consola ocupa el **28-29 %** de la altura útil; el vídeo, el resto. La barra de estado del vídeo es negra y va pegada al borde superior del panel izquierdo.
- La ventana no tiene menú lateral ni barra de estado inferior moderna. El menú superior es el clásico `Proyecto · Edición · Formato · Comandos Especiales · Vídeo · Ayuda` y en Ajuste añade `Ajuste`.
- El logo MR2 ocupa el centro de la consola; en el plugin Ajuste se sustituye por la tabla de macros de dos bancos.

#### 4.9.2 Barra de estado del vídeo

Evidencia: `frame_016.jpg`, `frame_020.jpg` de Video Principal; `frame_020.jpg` de Plugin Ajuste.

- Izquierda, dos líneas: `GUARDADO` / `NO GUARDADO` en **verde / rojo**, y `SINCRO OK` en verde o `n TC PENDIENTES` en ámbar.
- Centro: TC `HH:MM:SS` (sin frames) en blanco, caja negra con borde blanco; a su derecha `24.999 fps`.
- Derecha: `TAKE n` en rojo/naranja, `Rest. n` en amarillo, `▶ PLAY` y un pequeño vúmetro vertical.
- Bajo la barra, vúmetro segmentado verde→amarillo→rojo con **cursor blanco** (rectángulo con punta) que marca la posición; clic para hacer seek.
- En MR2 Sync se añade `MIC estado: ON-LINE / OFF-LINE` y `Takes Restantes`; el estado de MIC no aplica a PAU·TA hasta implementar grabación.

#### 4.9.3 Teclado numérico de la consola

Evidencia: manual §5 y `frame_045.jpg`, `frame_046.jpg` de Video Principal.

| Tecla | Función real | Nota PAU·TA |
|---|---|---|
| `0` | Corta el take en el TC actual. La etiqueta cambia a `SOLO TC` / `REPLACE TC` según F2. | El botón azul `INSERTA TAKE` siempre corta take; la tecla `0` respeta el modo. |
| `1` | Retrocede los segundos configurados (5 por defecto). | `settings.secondsStep`. |
| `2` | Play. | No es toggle: si ya reproduce, no hace nada. |
| `3` | Avanza los segundos configurados. | `settings.secondsStep`. |
| `4` | Retrocede los minutos configurados (5 por defecto). | **No** es “take anterior”. |
| `5` | Pausa. | No es toggle. |
| `6` | Avanza los minutos configurados. | **No** es “take siguiente”. |
| `7` | Ralentiza un paso y baja volumen; en Modo Ajuste marca TC IN del loop. | En Classic normal: velocidad/volumen. |
| `8` | Velocidad normal / sale del loop. | Limpia el loop si existe. |
| `9` | Acelera un paso y sube volumen; en Modo Ajuste marca TC OUT del loop. | En Classic normal: velocidad/volumen. |
| `.` | Inserta el TC entre paréntesis: `(SS)` o `(MM:SS)`. | `AÑADIR minuto` alterna ambos formatos. |

- `Comandos`, `Opciones` y `Syncro / TC` son botones con barra de color (cian / azul oscuro). Sus displays verdes son ajustes numéricos; el único documentado es **60 caracteres por línea**.
- `Propio / VIDEO` elige la fuente de audio; `Audio1 / Audio2` los canales izquierdo/derecho.
- `CONTAR TAKES` cuenta takes y rollos (`Rlls` / `Tks`); `INSERTA TAKE` corta take; `INSERTA ROLLO`; `CREAR GRÁFICO`; `VER GRÁFICO`; `AÑADIR minuto` alterna el TC corto.
- Etiquetas de tecla en blanco sobre tecla metálica oscura; displays verdes sobre caja pizarra; botonera azul con cápsulas circulares.

#### 4.9.4 Guion

Evidencia: `frame_020.jpg` de Plugin Ajuste; `pane_016.png`, `pane_037.png` de Video Principal.

- Fondo blanco puro, **Arial proporcional**, ~16-18 px a 1920 y línea de ~27-28 px.
- Todo el texto en negro; **sin colores por personaje** en el guion normal. `TAKE #n` y el TC en negrita; los nombres `*PERSONAJE*` en peso normal; diálogo normal.
- Separadores de guiones (`----`) como línea de guiones; tabulación fija entre nombre y diálogo.
- Barra de desplazamiento clásica a la derecha. Sin cabecera ni números de línea.
- Los colores de personaje pertenecen a El Gráfico, no al guion. Los resaltados amarillos/verdes de las capturas de Pautado son anotaciones del diálogo de pautado, no del editor normal.

#### 4.9.5 El Gráfico

Evidencia: `MR2-Dubbing Trabajando con guiones.../frame_006.jpg`, `frame_033.jpg`, `frame_045.jpg`; `Mr2-Dubbing Video Principal.../frame_074..079.jpg`.

- Ventana propia con barra de título verde `EL GRAFICO · <PROYECTO>`, swatches de color y `Pág 1/…`.
- Barra de menú `Gestionar Gráficos | Imprimir | Bases de Datos`; pestañas `Personajes | Pág1 | Pág2…`; botón `Actualizar todos`.
- Tabla **Personajes**: columnas `Personaje | Total | Actor | BD | Color | Forzar | Pos.`; `BD` en botón negro; `Color` abre el banner **COLOR SELECCIONADO** con 24 swatches; `Actualizar todos` aplica.
- Matriz: filas = personajes, columnas = takes; bloques sólidos del color del personaje; marcas especiales con código; totales por columna al pie.
- Informes impresos/copiables: `Recuento de takes x Personaje (Por Colores)`, `Recuento de takes x Personaje`, `Recuento de takes x Actor`, y listados `PERSONAJES (TAKES TOTALES ACONTECIDOS)` / `PERSONAJE = TAKES TOTALES LIMITADOS ACONTECIDOS`.
- La paleta observada incluye azul, rojo, amarillo, verde, naranja, cyan, magenta, violeta, granate, verde oscuro, azul marino, oliva, plata, rosa, marrón y negro. PAU·TA la fija en `MR2_COLORS` (24 entradas).

#### 4.9.6 Decisiones de implementación PAU·TA

- El perfil Studio de 12.5 se mantiene; el perfil Classic se especifica en 12.5.6 y en `ClassicConsole.tsx` / `ClassicGraphView.tsx`.
- Las teclas 4/6 son ±minutos (no take anterior/siguiente); 5 es pausa y 2 play.
- `AÑADIR minuto` ya no navega a Convocatorias: alterna `(SS)` / `(MM:SS)`.
- El estado `NO GUARDADO` es rojo, no ámbar.
- El Gráfico Classic muestra la matriz por páginas y la tabla de personajes con edición de color; el perfil Studio conserva la matriz moderna editable.
- **Pendiente de validar:** si `7/9` ajustan velocidad y volumen simultáneamente o solo uno; PAU·TA los aplica ambos como aproximación y lo documenta. El offset exacto de `Syncro / TC` se integrará con `TimecodeOffset` del core.

---

## 5. Agenda / Convocatorias

### 5.1 Modelo de datos

**[A]** La base Access `cnv` contiene tres tablas:

```sql
CREATE TABLE `Estadillo` (
    `Id` INTEGER,
    `Personaje` varchar,
    `Actor` varchar,
    `Takes` INTEGER,
    `TakesPendientes` INTEGER,
    PRIMARY KEY (`Id`)
);

CREATE TABLE `Proyecto` (
    `Id` INTEGER,
    `Nombre` varchar,
    `Ayudante` varchar,
    `Director` varchar,
    `Ajustador` varchar,
    `Traductor` varchar,
    `Mezclador` varchar,
    PRIMARY KEY (`Id`)
);

CREATE TABLE `Agenda` (
    `Id` INTEGER,
    `Actor` varchar,
    `Personaje` varchar,
    `TakesHora` INTEGER,
    `Hora` varchar,
    `TakesTot` INTEGER,
    `Fecha` DateTime,
    `Fin` varchar,
    `Sala` varchar,
    `Convo` varchar,
    `Tecnico` varchar,
    `ListaTakes` TEXT,
    `Takes` INTEGER,
    PRIMARY KEY (`Id`)
);
```

Interpretación:

- `Estadillo`: takes totales y pendientes por personaje/actor.
- `Proyecto`: datos de cabecera; `Ajustador` existe en la BD aunque el manual no lo mencione en el diálogo.
- `Agenda`: una fila por asignación actor/personaje a una convocatoria; `ListaTakes` guarda los takes asignados (rangos), `Convo` el turno (mañana/tarde), `Hora`/`Fin` las horas, `TakesHora` el rendimiento, `TakesTot`/`Takes` los totales.

### 5.2 Flujo de la ventana

**[M][C]**

1. Abrir **CONVOCATORIAS**.
2. Rellenar cabecera del proyecto:
   - Título de la película (por defecto, nombre del proyecto).
   - Ayudante.
   - Director.
   - Traductor.
   - Mezclador.
   - Los campos que no se necesiten pueden quedar vacíos. **[M]**
3. **Crear Nueva Convocatoria**.
4. Introducir:
   - Fecha (`DD/MM/AAAA` o `DD/MM/AA`).
   - Sala.
   - Técnico.
   - Turno: **Mañana** o **Tarde**.
5. Confirmar con **OK**.
6. Asignar actores:
   - Seleccionar la celda del actor.
   - Clic izquierdo: diálogo “Introduce los takes”; permite añadir el total del actor o escribir menos; al pulsar sobre el texto se añaden todos.
   - Introducir la hora de inicio (`HH:MM`).
   - La convocatoria se resalta en verde.
7. Ajustar `TakesHora` por actor si se desea; se recalcula la hora de fin.
8. **Generar RTF** para previsualizar.
9. **Guarda RTF** para guardar.

### 5.3 Cálculos

**Takes restantes:**

```text
restantes = total_takes_proyecto - suma(takes_asignados_en_convocatorias_activas)
```

Se muestra en rojo y disminuye al asignar; aumenta al borrar una asignación.

**Takes de un actor:**

```text
takes_actor = suma(takes de todos sus personajes computables)
```

Si el actor tiene varios personajes, se seleccionan todos automáticamente y se suma. **[M]**

**Hora de fin:**

```text
duracion = takes_asignados / takes_por_hora
fin = hora_inicio + duracion
```

La fórmula exacta y el redondeo no están documentados. **[?]** PAUTA usará minutos, redondeo configurable (por defecto al minuto) y mostrará el cálculo. Se validará con una convocatoria real.

**Barra de uso de sala [M][C]:** barra azul encima del listado que indica el uso aproximado de la sala según las convocatorias generadas.

### 5.4 Reglas de conflicto

**[M]**

- Un actor asignado a otra convocatoria aparece en **rojo** y no se puede asignar a la nueva.
- Para liberarlo, clic derecho sobre la convocatoria anterior; se borra la asignación y se libera el actor.
- Al borrar, el número rojo de takes restantes vuelve a aumentar.
- Si un actor tiene varios personajes, se asignan todos juntos; se puede agrupar por actor.
- Varias convocatorias para el mismo día/sala se acumulan y comparten la barra de uso.

**Decisión PAUTA [P]:** la regla “un actor solo en una convocatoria activa” se conserva por compatibilidad, pero se podrá configurar “permitir varias convocatorias por actor en fechas distintas” con aviso, sin alterar el comportamiento por defecto.

### 5.5 Opciones de visualización del RTF

**[M][C]**

- **Separador `-`:** los takes se muestran separados con `-` en vez de `|`.
- **Agrupar actores:** agrupa actores con más de un personaje.
- **Agregar Tabla en RTF:** muestra/oculta la tabla en el encabezado del RTF.

**Contenido del RTF [C]:**

La captura del manual muestra este encabezado y cuerpo:

```text
CONVO: 06/08/2018 MAÑANA
TÉCNICO: Nico   SALA: 1
AYUDANTE: ...
DIRECTOR: ...
TRADUCTOR: ...
MEZCLADOR: ...
TÍTULO: Asesinato en Manhattan DEMO   TOTALES: 76

FECHA: 06/08/2018
08:30  Juan Perez [76 Takes]
       PERSONAJE (Takes)
       001-003 007-008 011-014 ...
```

Reglas:

- Cabecera con `CONVO:`, fecha, turno, técnico, sala, ayudante, director, traductor, mezclador, título y totales.
- Por actor: hora, nombre, número de takes, personajes y lista/rangos de takes.
- Separador `|` por defecto o `-` si se activa.
- La tabla del encabezado se puede ocultar con “Agregar Tabla en RTF”.
- Los actores con varios personajes se pueden agrupar.

**Guardado [M][C]:**

- Carpeta `CONVOCATORIAS` dentro del proyecto, o la ruta configurada en Opciones.
- Subcarpetas separadas por: **día (nombre de la película) / mañana-tarde / sala**.
- El botón rojo **Guarda RTF** genera el archivo.

Patrón propuesto:

```text
CONVOCATORIAS/
  <Título de la película>/
    <AAAA-MM-DD>/
      <Mañana|Tarde>/
        <Sala>.rtf
```

La jerarquía exacta puede variar; se validará con una instalación real. **[?]**

---

## 6. DubCard

**[M][C]**

- Se genera desde la ventana de Convocatorias, una vez rellenados los campos.
- Botón **VER DUBCARD** muestra la ficha en pantalla.
- La ventana de la ficha tiene **GENERAR** (guarda) y **CERRAR**; el archivo de salida es **BMP** en la carpeta del proyecto. **[C]**
- Fondo negro, título centrado, personajes a la izquierda, actores a la derecha, equipo técnico y logo al pie. **[C]**
- Logo personalizable: `Logo.jpg` de **560×160 px** en la carpeta del programa; sustituye al logo por defecto.
- Número de actores: **entre 4 y 10**, ordenados de mayor a menor por número de takes.
- Contenido:
  - Título del proyecto.
  - Personajes (columna izquierda).
  - Actores (columna derecha).
  - Director, traductor, mezclador.
  - Estudio de doblaje y logo.
- La ficha se entrega a la plataforma que la solicite.

**PAUTA v2 [P]:**

- Mantener BMP para compatibilidad y añadir PNG/PDF.
- Editor de plantilla con logo, colores y campos.
- Validación de 4-10 actores y orden por takes.
- Vista previa en vivo.

---

## 7. Archivos legacy: estructura y compatibilidad

### 7.1 `settings`

**Ubicación:** carpeta del programa (junto a `MR2Dubbing_v33.exe`). Es configuración global del usuario, no del proyecto.

**Formato [A]:**

- Texto ANSI/CP1252, CRLF.
- Un valor por línea.
- Valores escalares: enteros sin comillas (`0`, `1`, `5`, `300`).
- Cadenas: entre comillas dobles (`"http://mr2.es"`, `"MR2-DUBBING"`).
- Booleanos: pueden aparecer como `#TRUE#`/`#FALSE#` sin comillas o como `"#TRUE#"`/`"#FALSE#"` entre comillas. Ambos estilos deben conservarse.
- Cadena vacía: `""`.
- **Valor multilínea:** el valor 34 (lista de subtítulos) termina con un CRLF **dentro** de las comillas; por eso el archivo tiene 60 líneas físicas y 59 valores lógicos. El parser debe aceptar cadenas entrecomilladas que ocupen varias líneas.
- No hay claves ni cabecera: el orden es implícito. Es un **vector posicional**, no un INI/JSON.

**Tabla de 59 valores lógicos (archivo de ejemplo):**

| # | Valor por defecto | Interpretación | Conf. |
|---:|---|---|---|
| 1 | `"0"` | Posible preset/última configuración de pautado. | [?] |
| 2 | `"5"` | Avance/retroceso en segundos. | [M] |
| 3 | `"5"` | Avance/retroceso en minutos. | [M] |
| 4 | `"300"` | Intervalo de backup en segundos. | [M] |
| 5 | `"0"` | Desconocido (posible estado de asociación/idioma). | [?] |
| 6 | `"-"` | Ruta MR2. | [M] |
| 7 | `"-"` | Ruta Vídeo. | [M] |
| 8 | `"-"` | Ruta Conv. | [M] |
| 9 | `"-"` | Ruta Actores. | [M] |
| 10 | `"#FALSE#"` | Booleano textual desconocido. | [?] |
| 11 | `"#TRUE#"` | Booleano textual desconocido. | [?] |
| 12 | `"#FALSE#"` | Booleano textual desconocido. | [?] |
| 13 | `0` | Desconocido. | [?] |
| 14 | `"-"` | Ruta adicional (¿backups/plantillas/series?). | [?] |
| 15 | `"http://mr2.es"` | Web de ayuda. | [M] |
| 16 | `1` | Flag desconocido (posible opción de exportación). | [?] |
| 17 | `1` | Flag desconocido. | [?] |
| 18 | `1` | Flag desconocido. | [?] |
| 19 | `"1"` | Valor textual desconocido. | [?] |
| 20 | `"-"` | Ruta adicional. | [?] |
| 21 | `0` | Desconocido. | [?] |
| 22 | `""` | Cadena vacía (¿último proyecto/ruta?). | [?] |
| 23 | `"1"` | Valor textual desconocido. | [?] |
| 24 | `#FALSE#` | Flag de plugin/compatibilidad. | [?] |
| 25 | `#TRUE#` | Probable “Compatibilidad con Gráfico vertical”. | [I] |
| 26 | `#FALSE#` | Flag de plugin (¿Lhex/Ajuste?). | [?] |
| 27 | `0` | Desconocido. | [?] |
| 28 | `0` | Desconocido. | [?] |
| 29 | `""` | Desconocido. | [?] |
| 30 | `""` | Desconocido. | [?] |
| 31 | `1` | Desconocido. | [?] |
| 32 | `"0"` | Desconocido. | [?] |
| 33 | `1` | Desconocido. | [?] |
| 34 | `"INSERTO / SUBTÍTULO / … / SUBTITOLS` + CRLF + `"` | Lista exacta de personajes de subtítulos. | [M][A] |
| 35 | `0` | Desconocido. | [?] |
| 36 | `"49"` | Líneas por página del gráfico. | [M] |
| 37 | `3` | Calidad de impresión (Alta = 3). | [I] |
| 38 | `"10"` | Nº Takes x hora. | [M] |
| 39 | `"30"` | Nº Takes x hora (Banda Aparte). | [M] |
| 40 | `0` | Desconocido. | [?] |
| 41 | `0` | Desconocido. | [?] |
| 42 | `0` | Desconocido. | [?] |
| 43 | `"8"` | Número de actores de la DubCard (4-10). | [I] |
| 44 | `0` | Desconocido. | [?] |
| 45 | `0` | Desconocido. | [?] |
| 46 | `0` | Desconocido. | [?] |
| 47 | `""` | Desconocido. | [?] |
| 48 | `#TRUE#` | Flag (posible “Exportar CSV”/“Con asteriscos”). | [?] |
| 49 | `#FALSE#` | Flag desconocido. | [?] |
| 50 | `#FALSE#` | Flag desconocido. | [?] |
| 51 | `1` | Modo de exportación Office (1 = código de barras). | [I] |
| 52 | `"MR2-DUBBING"` | Texto de cabecera de exportación Office. | [M][A] |
| 53 | `"Elfring Bar Code 39 d Ht"` | Font de código de barras. | [M][A] |
| 54 | `"23"` | Tamaño de la font de código de barras. | [M][A] |
| 55 | `0` | Desconocido. | [?] |
| 56 | `0` | Desconocido. | [?] |
| 57 | `"20"` | Longitud máxima de personaje (20; opción 35). | [I] |
| 58 | `0` | Desconocido. | [?] |
| 59 | `0` | Desconocido. | [?] |

**Estrategia de compatibilidad [P]:**

- PAUTA define un `LegacySettings` con **59 slots tipados** y conserva los valores crudos de los slots desconocidos.
- Al guardar, escribe los 59 valores en el mismo orden; para los desconocidos, reemite el valor original con su estilo (comillas/no comillas).
- Si el archivo tiene más o menos valores, no lo corrompe: avisa y conserva el resto en un bloque `extra`.
- La UI v2 expone solo los campos conocidos; los desconocidos se muestran en “Avanzado → Compatibilidad”.
- **No** se debe regenerar `settings` desde cero salvo que el usuario lo pida; se parte del archivo existente.

### 7.2 Bancos de macros `1` y `2`

**Ubicación:** carpeta del programa. **Formato [A]:**

- ANSI/CP1252, CRLF.
- **44 valores por banco**: 22 textos y 22 flags.
- Los valores se agrupan en **dos bloques de 11**:
  - Bloque A: textos 1-11, luego flags 1-11.
  - Bloque B: textos 12-22, luego flags 12-22.
- Textos entre comillas dobles; flags enteros `0`/`1`.
- `1` en el flag = insertar el texto y añadir **TAB** detrás (útil para `*PERSONAJE*`).
- `0` = insertar solo el texto.
- El manual afirma **22 atajos por banco** pero los etiqueta como `Ctrl+F1`…`Ctrl+F12` y `Mayúsculas+F1`…`Mayúsculas+F12` (24 etiquetas). Es una contradicción del propio manual. El archivo solo almacena 22 textos + 22 flags. **[M][A]**
- **F12 está reservada** para “Cambio de secuencia” en el editor; la distribución funcional coherente es **11 + 11** (F1-F11 con Ctrl y con Shift), dejando F12 fuera. **[I]** Si una instalación real demuestra otra distribución, PAUTA la importa sin reinterpretar el archivo.
- Los espacios iniciales/finales de los textos son significativos; no se recortan.

**Contenido exacto [A]:**

| Slot | Banco 1 (`1`) | Flag 1 | Banco 2 (`2`) | Flag 2 |
|---:|---|---:|---|---:|
| 1 | `" (ON) "` | 0 | `"(VO)"` | 0 |
| 2 | `" (OFF) "` | 0 | `"(RISA)"` | 0 |
| 3 | `" (G)"` | 0 | `"(G)"` | 0 |
| 4 | `" (GS)"` | 0 | `"(BESO)"` | 0 |
| 5 | `" (CP) "` | 0 | `"(AMBIENTE)"` | 0 |
| 6 | `" (DE) "` | 0 | `"(RADIO)"` | 0 |
| 7 | `" (AD LIBS)"` | 0 | `"(RIE)"` | 0 |
| 8 | `" (P) "` | 0 | `"(LLORA)"` | 0 |
| 9 | `" (TLF) "` | 0 | `"(DE)"` | 0 |
| 10 | `" (FILTR) "` | 0 | `"(ON)"` | 0 |
| 11 | `" (TAP) "` | 0 | `"(OFF)"` | 0 |
| 12 | `" (TV) "` | 0 | `"(VO)"` | 0 |
| 13 | `" (RADIO) "` | 0 | `"(RISA)"` | 0 |
| 14 | `" (SORBE) "` | 0 | `"(G)"` | 0 |
| 15 | `" (BESO)"` | 0 | `"(BESO)"` | 0 |
| 16 | `" (GRITO)"` | 0 | `"(AMBIENTE)"` | 0 |
| 17 | `" (RESP)"` | 0 | `"(RADIO)"` | 0 |
| 18 | `" (SILBA)"` | 0 | `"(RIE)"` | 0 |
| 19 | `" (ORIGINAL)"` | 0 | `"(LLORA)"` | 0 |
| 20 | `" / "` | 0 | `"*JUAN*"` | 1 |
| 21 | `""` | 0 | `"*ELSA*"` | 1 |
| 22 | `""` | 0 | `"*SANDRINE*"` | 1 |

**Lectura/escritura [P]:**

- Leer exactamente 44 líneas; si hay menos, rellenar con `""`/`0`; si hay más, conservar el excedente.
- Al guardar, escribir primero textos 1-11, flags 1-11, textos 12-22, flags 12-22.
- No deduplicar ni normalizar espacios.
- Si el usuario cambia un texto con `|` o `"`, escapar/entrecomillar correctamente según el formato legacy (las comillas internas no están documentadas; se validará).

### 7.3 `macros`

**Ubicación:** carpeta del programa. **Formato [A]:**

- ANSI/CP1252, CRLF.
- **4 pares** texto/flag: el texto entre comillas, el flag en la línea siguiente.
- Flag `1` = añadir TAB; `0` = no.
- Corresponden a `Ctrl+F1`…`Ctrl+F4`.

| # | Texto | Flag | Atajo |
|---:|---|---:|---|
| 1 | `"*AMBIENTE*"` | 1 | `Ctrl+F1` |
| 2 | `"*VO*"` | 1 | `Ctrl+F2` |
| 3 | `"**"` | 1 | `Ctrl+F3` |
| 4 | `"**"` | 1 | `Ctrl+F4` |

**Nota [M][C]:** la etiqueta de Opciones puede mostrar `Ctrl+Shi+F1`; el manual y el menú Edición usan `Ctrl+F1`. PAUTA conserva `Ctrl+F1` y muestra la etiqueta clásica en el perfil “MR2 Classic”.

### 7.4 `Actores.txt`

**Formato [A]:**

- Texto plano **ISO-8859-1** (Latin-1), CRLF. En la práctica Windows escribe CP1252; PAUTA lee ISO-8859-1 por defecto, acepta CP1252 y conserva los bytes al reescribir.
- **Un actor por línea**.
- Sin cabecera, sin comas, sin columnas.
- Puede contener espacios, acentos y caracteres especiales (`Jorge García`, `Lucía Andro`).
- Líneas vacías: se ignoran; no se crean actores vacíos.
- El archivo de ejemplo no termina en CRLF; el parser debe aceptar la última línea sin salto.
- No hay IDs: el nombre es la clave. Si hay duplicados, se conservan y se avisa; la asignación por nombre puede ser ambigua. **[I]**

**Ejemplo:**

```text
Juan Perez
Ana Lindo
Jorge García
Pedro González
Eva López
Ines Rojas
Lucía Andro
Augusto Grande
Silvia Pinos
Carlos Fernandez
```

**Uso [M]:** se carga desde **Bases de Datos → Cargar base de datos de actores** o desde **Opciones → Actores**. Alimenta el reparto manual y el automático. Las listas de series se gestionan aparte (cargar/guardar/editar/guardar como).

**PAUTA v2 [P]:** mantiene `Actores.txt` como formato de intercambio y añade una tabla de actores en `.mr2x` con IDs estables, alias y series, sin romper la importación/exportación.

### 7.5 `cnv` (Access) y `cnv_schema.sql`

- `cnv` es una base **Microsoft Access Jet 4.0** de 212 992 bytes.
- Contiene las tablas `Estadillo`, `Proyecto` y `Agenda` (ver 5.1).
- `cnv_schema.sql` es el volcado de esquema generado con `mdbtools`; usa tipos Access (`INTEGER`, `varchar`, `DateTime`, `TEXT`).
- `cnv_datos.txt` solo contiene las cabeceras, sin filas de datos.
- **PAUTA v2 [P]:** importa `cnv` a `.mr2x` (SQLite) conservando IDs y campos; ofrece exportación a Access solo si es necesaria para interoperar con instalaciones legacy.

### 7.6 Proyecto `.mr2`, carpetas y nombres

**Confirmado [M]:**

- Extensión de proyecto: `.mr2`.
- Se puede asociar/desasociar la extensión al programa.
- El proyecto referencia un archivo de texto y una imagen de vídeo.
- Carpetas:
  - `Backups/` dentro del proyecto.
  - `CONVOCATORIAS/` dentro del proyecto o en la ruta configurada.
  - `Logo.jpg` 560×160 en la carpeta del programa para DubCard.
- Nombres:
  - Backup: `aa_mm_dd – hh_mm_ss (código interno –código interno).bak`; en la práctica `18_08_17 - 12_30_27.bak`.
  - Gráfico: `(nombre del proyecto) GRAFICO Excel(XLM).xlm`.
  - Personaje: `(nombre personaje TAKES) - nombre del proyecto.rtf`.
  - Subtítulos: `<proyecto> SUBTITULOS(XLM).xlm`, `<proyecto> SUBTITULOS (SRT).srt`.
  - DubCard: `<proyecto>.bmp` en la carpeta del proyecto **[I]**.

**No documentado [?]:**

- La estructura binaria/textual interna de `.mr2`.
- El nombre exacto del BMP de DubCard.
- La sintaxis exacta de los marcadores de rollo.
- El formato exacto del XLM (¿SpreadsheetML 2003, binario Excel, macro sheet?).

**Decisión [P]:** el formato canónico de PAUTA será `.mr2x` (SQLite). La importación de `.mr2` se implementará tras obtener muestras reales; hasta entonces, PAUTA puede abrir el texto/vídeo/configuración y crear un `.mr2x`, pero no afirmará round-trip binario de `.mr2`.

### 7.7 Reglas de round-trip

1. **No reescribir archivos no modificados.** Guardar solo si hay cambios.
2. **Conservar encoding y CRLF** en `settings`, `1`, `2`, `macros`, `Actores.txt`, `.txt`.
3. **Conservar comillas, espacios y flags** de macros.
4. **Conservar los 59 slots** de `settings`, incluidos los desconocidos y el valor multilínea 34.
5. **Conservar las 44 líneas** de cada banco.
6. **Conservar el orden y los comentarios** de `cnv` al exportar; en `.mr2x`, migrar datos, no esquema Access.
7. **RTF:** conservar runs, colores, fuentes, tabulaciones, texto oculto y metadatos; no reescribir el RTF completo si solo se cambia texto.
8. **Nunca “corregir” un archivo legacy** (tildes, espacios, `XLM`, `PUGIN`) sin permiso; la compatibilidad incluye las rarezas.

---

## 8. Modelo de datos `.mr2x` (SQLite)

**Propósito [P]:** sustituir la combinación de `.mr2` + `cnv` + archivos sueltos por una base SQLite portátil, transaccional y versionable, sin perder la capacidad de importar/exportar los formatos legacy.

### 8.1 Principios

- SQLite con `WAL`, `foreign_keys=ON`, `journal_mode=WAL`.
- Migraciones versionadas (`schema_version`).
- IDs estables (UUID/TEXT o INTEGER autoincremental) para proyectos, personajes, actores, takes y convocatorias.
- Texto completo y RTF se guardan como **assets** referenciados, no como BLOBs gigantes; se conserva el archivo original y un snapshot.
- Los campos legacy desconocidos se guardan en tablas `legacy_*` o en JSON `extra_json`.
- Nada de `.unwrap()`/`.expect()` en producción; errores con `thiserror`.

### 8.2 Esquema propuesto

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE schema_version (
    version INTEGER NOT NULL,
    applied_at TEXT NOT NULL
);

CREATE TABLE proyecto (
    id TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    titulo TEXT,
    ayudante TEXT,
    director TEXT,
    ajustador TEXT,
    traductor TEXT,
    mezclador TEXT,
    ruta_texto TEXT,
    ruta_video TEXT,
    fps_num INTEGER NOT NULL DEFAULT 25,
    fps_den INTEGER NOT NULL DEFAULT 1,
    drop_frame INTEGER NOT NULL DEFAULT 0,
    tc_inicio TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    extra_json TEXT
);

CREATE TABLE personaje (
    id TEXT PRIMARY KEY,
    proyecto_id TEXT NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
    nombre TEXT NOT NULL,
    nombre_normalizado TEXT NOT NULL,
    color TEXT,
    orden_vertical INTEGER,
    es_subtitulo INTEGER NOT NULL DEFAULT 0,
    extra_json TEXT,
    UNIQUE(proyecto_id, nombre)
);

CREATE TABLE actor (
    id TEXT PRIMARY KEY,
    proyecto_id TEXT NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
    nombre TEXT NOT NULL,
    alias TEXT,
    serie TEXT,
    extra_json TEXT
);

CREATE TABLE take (
    id TEXT PRIMARY KEY,
    proyecto_id TEXT NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
    numero INTEGER NOT NULL,
    tc TEXT NOT NULL,              -- HH:MM:SS:FF normalizado
    tc_frames INTEGER,             -- frames absolutos
    rollo TEXT,
    pagina INTEGER,
    orden INTEGER NOT NULL,
    extra_json TEXT,
    UNIQUE(proyecto_id, numero)
);

CREATE TABLE intervencion (
    id TEXT PRIMARY KEY,
    take_id TEXT NOT NULL REFERENCES take(id) ON DELETE CASCADE,
    personaje_id TEXT NOT NULL REFERENCES personaje(id) ON DELETE CASCADE,
    texto TEXT NOT NULL,
    orden INTEGER NOT NULL,
    marcas_json TEXT,
    color_texto TEXT,
    extra_json TEXT
);

CREATE TABLE asignacion_personaje (
    proyecto_id TEXT NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
    personaje_id TEXT NOT NULL REFERENCES personaje(id) ON DELETE CASCADE,
    actor_id TEXT REFERENCES actor(id) ON DELETE SET NULL,
    marca TEXT NOT NULL DEFAULT 'X',  -- X, ST, VO, R, S, O
    PRIMARY KEY (proyecto_id, personaje_id)
);

CREATE TABLE estadillo (
    id TEXT PRIMARY KEY,
    proyecto_id TEXT NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
    personaje_id TEXT NOT NULL REFERENCES personaje(id) ON DELETE CASCADE,
    actor_id TEXT REFERENCES actor(id) ON DELETE SET NULL,
    takes INTEGER NOT NULL DEFAULT 0,
    takes_pendientes INTEGER NOT NULL DEFAULT 0,
    extra_json TEXT
);

CREATE TABLE convocatoria (
    id TEXT PRIMARY KEY,
    proyecto_id TEXT NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
    fecha TEXT NOT NULL,           -- ISO-8601
    sala TEXT,
    tecnico TEXT,
    turno TEXT NOT NULL CHECK (turno IN ('Mañana','Tarde')),
    nota TEXT,
    created_at TEXT NOT NULL,
    extra_json TEXT
);

CREATE TABLE convocatoria_asignacion (
    id TEXT PRIMARY KEY,
    convocatoria_id TEXT NOT NULL REFERENCES convocatoria(id) ON DELETE CASCADE,
    actor_id TEXT NOT NULL REFERENCES actor(id),
    personaje_id TEXT REFERENCES personaje(id),
    takes_hora INTEGER,
    hora TEXT,
    fin TEXT,
    takes_tot INTEGER,
    takes INTEGER,
    lista_takes TEXT,
    extra_json TEXT
);

CREATE TABLE dubcard (
    id TEXT PRIMARY KEY,
    proyecto_id TEXT NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
    titulo TEXT,
    logo_path TEXT,
    num_actores INTEGER NOT NULL DEFAULT 8 CHECK (num_actores BETWEEN 4 AND 10),
    plantilla_json TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE ajuste_banco (
    id TEXT PRIMARY KEY,
    proyecto_id TEXT REFERENCES proyecto(id) ON DELETE CASCADE,
    numero INTEGER NOT NULL,       -- 1 o 2
    slot INTEGER NOT NULL,         -- 1..22
    texto TEXT NOT NULL DEFAULT '',
    add_tab INTEGER NOT NULL DEFAULT 0,
    UNIQUE(proyecto_id, numero, slot)
);

CREATE TABLE ajuste_macro (
    id TEXT PRIMARY KEY,
    proyecto_id TEXT REFERENCES proyecto(id) ON DELETE CASCADE,
    slot INTEGER NOT NULL,         -- 1..4
    texto TEXT NOT NULL DEFAULT '',
    add_tab INTEGER NOT NULL DEFAULT 0,
    UNIQUE(proyecto_id, slot)
);

CREATE TABLE snapshot (
    id TEXT PRIMARY KEY,
    proyecto_id TEXT NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    motivo TEXT,
    ruta_texto TEXT,
    ruta_rtf TEXT,
    tc TEXT,
    hash TEXT
);

CREATE TABLE waveform_cache (
    id TEXT PRIMARY KEY,
    proyecto_id TEXT NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
    ruta_video TEXT NOT NULL,
    version INTEGER NOT NULL,
    niveles_json TEXT,              -- rutas/offsets de peaks multirresolución
    created_at TEXT NOT NULL
);
```

**Índices mínimos:** `take(proyecto_id, numero)`, `intervencion(take_id, orden)`, `personaje(proyecto_id, nombre_normalizado)`, `convocatoria(proyecto_id, fecha)`, `convocatoria_asignacion(convocatoria_id, actor_id)`.

**Búsqueda:** tabla virtual FTS5 `busqueda` con `proyecto_id`, `tipo`, `ref_id`, `texto`, `tc`, `personaje`, `actor`; se actualiza por triggers o en la capa de aplicación.

### 8.3 Migración desde legacy

1. Importar `Actores.txt` → `actor`.
2. Parsear el texto → `take` + `intervencion` + `personaje`.
3. Importar `cnv` → `estadillo`, `proyecto`, `agenda` → `convocatoria`/`convocatoria_asignacion`.
4. Importar bancos `1`/`2` y `macros` → `ajuste_banco`/`ajuste_macro`.
5. Importar `settings` → preferencias de usuario (globales, no del proyecto).
6. Guardar el texto original como asset y un snapshot inicial.
7. Marcar el proyecto como “migrado” y conservar acceso de solo lectura al original.

---

## 9. Mejoras modernas v2

### 9.1 Principios de diseño

- **Compatibilidad primero:** toda mejora tiene un camino de vuelta al flujo clásico.
- **Cero modalidad forzada:** no bloquear la edición con diálogos; usar paneles laterales, comandos y notificaciones.
- **Rendimiento:** la UI nunca espera a la decodificación, al waveform ni al índice; todo lo pesado va a Rust/hilo de fondo.
- **Accesibilidad:** teclado completo, foco visible, contraste AA, lectores de pantalla.
- **Offline:** el flujo de trabajo no depende de Internet.

### 9.2 Reproductor de vídeo integrado con waveform

#### 9.2.1 Requisitos funcionales

1. **Vídeo integrado** en la misma pantalla del guión, con opción de ventana extra y pantalla completa.
2. **Frame-accurate:** decodificación y seek por frame, no por tiempo aproximado.
3. **Framerate:** 23.976, 24, 25, 29.97 (drop/no-drop), 30; también 50/59.94/60 como extensión.
4. **Timecode:** overlay configurable (TC del programa, TC del vídeo, frames, fps, drop-frame).
5. **Controles clásicos:** play/pausa, 5 s, 5 min, velocidad, volumen, canales de audio, loop.
6. **Waveform** de audio bajo el vídeo, sincronizada con el TC.
7. **Zoom temporal** y desplazamiento; la barra de posición sigue al playhead.
8. **Marcadores de take** sobre la waveform: cada take con su TC, color y personaje.
9. **Selección de región** para loop; `7`/`9` marcan inicio/fin, `8` sale.
10. **Click-to-seek:** clic en la waveform mueve el vídeo y, si “Seguir reproducción” está activo, el cursor del guión al take correspondiente.
11. **Sincronía:** si el vídeo tiene TC quemado, el ajuste manual sigue disponible; la waveform se alinea con el TC del proyecto.
12. **Audio:** selección de canal izquierdo/derecho, mono, mute, solo; medidores.
13. **Velocidad:** 0.25× a 4×, con pitch compensation opcional.
14. **Cache:** peaks de waveform por proyecto y archivo; no recalcular si no cambia el vídeo.

#### 9.2.2 Arquitectura técnica

- Decodificación: FFmpeg como sidecar o `libmpv`/`symphonia` para audio; Tauri v2 permite binarios laterales.
- Extracción de audio a PCM temporal o streaming; cálculo de peaks en Rust con `rayon`.
- Estructura de peaks multirresolución: nivel 0 = 1 peak por 10 ms; niveles superiores para zoom out.
- Almacenamiento: `waveform_cache` + archivos `.peaks` en `cache/waveforms/`.
- Reproducción: `<video>` para formatos web-safe; fallback a libmpv para codecs legacy (MPEG-2, DNxHD, ProRes).
- Sincronía: reloj maestro = audio; el vídeo se ajusta; el TC se deriva de `fps_num/fps_den` y del offset del proyecto.
- Frame step: `frame = round(t * fps)` con aritmética racional; no usar `f64` para el TC.
- Loop: `requestAnimationFrame` + `currentTime` o API nativa de libmpv; precisión de ±1 frame.

#### 9.2.3 Integración con el flujo clásico

- `0` sigue cortando el take en el frame actual.
- `F2` sigue ciclando SOLO TC / REPLACE TC / OFF.
- `F11` sigue yendo al TC seleccionado; `F11+PLAY` sigue haciendo play.
- `7/8/9` siguen funcionando; la waveform no secuestra el teclado.
- El botón `Syncro/TC` y el offset siguen en el mismo lugar.
- La barra de proyecto sigue mostrando guardado/sincronizado/TC/frames/fps/velocidad.

**Sincronización bidireccional (texto ↔ vídeo):**

| Dirección | Disparador | Efecto |
|---|---|---|
| Vídeo → texto | Playhead, clic en waveform, arrastre de la barra de posición, salto 1/3/4/6. | Resalta el take activo y el personaje que interviene; opcionalmente mueve el cursor del guion (`Seguir reproducción`, activado por defecto en modo lectura, desactivado en edición). |
| Texto → vídeo | Clic en un TC, selección de un take en el rail, `F11`, edición manual de un TC, inserción con `0`. | Hace seek al frame exacto; si el TC está incompleto, usa el inicio del take; si se edita un TC, el vídeo se mueve tras confirmar (Enter o blur), no en cada tecla. |
| Bidireccional | Cambio de offset/sincronía, undo/redo, salto de revisión. | Recalcula ambos lados desde el modelo; nunca se produce un bucle de eventos: el cambio se aplica una sola vez con una marca de transacción. |

Reglas:

1. El modelo (`tc_frames`, `fps`, `offset`) es la única fuente de verdad; ni el `<video>` ni la waveform escriben el TC directamente.
2. Un seek por clic en waveform no mueve el cursor del guion si el usuario está escribiendo (`Seguir reproducción` off); solo resalta el take.
3. `0` usa el TC del frame visible en el momento de la pulsación, no el último TC mostrado en la barra (pueden diferir < 1 frame).
4. `F11` va al TC del texto y, si `F11+PLAY` está activo, reproduce; si no, queda en pausa.
5. Si el vídeo no tiene TC quemado, la sincronía es la del proyecto; el usuario puede ajustarla con `Syncro/TC` sin alterar los TC del guion.
6. La latencia percibida entre clic y seek debe ser < 150 ms; el resaltado del take, < 50 ms.

#### 9.2.4 Criterios de aceptación

- Seek a un TC arbitrario en < 150 ms en un vídeo de 2 h en SSD.
- Waveform de 1 h de audio lista en < 5 s en segundo plano; la UI no se bloquea.
- Desviación audio/vídeo < 1 frame tras 1 h de reproducción.
- Loop de 2 s sin deriva perceptible.
- Ningún atajo clásico deja de funcionar.

### 9.3 Búsqueda instantánea

#### 9.3.1 Requisitos

1. **Búsqueda global** `Cmd/Ctrl+K` (command palette, ver 12.11) y búsqueda en documento `Cmd/Ctrl+Shift+F`.
2. Indexa:
   - texto de intervenciones;
   - nombres de personaje y actor;
   - números de take;
   - TC (entrada exacta o rango);
   - marcas (`(ON)`, `(OFF)`, `(BESO)`…);
   - convocatorias y DubCard.
3. **Resultados instantáneos** con resaltado y contexto (línea anterior/siguiente).
4. **Filtros**: `personaje:MARTA`, `actor:Ana`, `take:12`, `tc:00:10:00`, `marca:ON`, `color:rojo`.
5. **Navegación por teclado**: flechas, Enter para ir, Esc para cerrar, Tab para filtros.
6. **Ir a**: take, TC, personaje, línea, convocatoria.
7. **Reemplazar** con vista previa y deshacer; opción “reemplazar en selección”.
8. **Búsqueda difusa** tolerante a acentos y mayúsculas; opción exacta.
9. **Sin bloqueo:** debounce de 30-50 ms; resultados en < 50 ms para 20 000 líneas.
10. **Búsqueda entre proyectos** (opcional) con índice global.

#### 9.3.2 Implementación

- SQLite FTS5 con tokenizador `unicode61 remove_diacritics 2`.
- Índice incremental al guardar; reconstrucción completa bajo demanda.
- Para texto en edición, índice en memoria (Rust) y reconciliación al guardar.
- Búsqueda de TC: convertir a frames y comparar enteros.
- Resultados paginados (50) con “ver más”.
- Cache de últimas búsquedas y favoritos.

#### 9.3.3 Compatibilidad

- El diálogo clásico **Buscar/Reemplazar** sigue existiendo y se abre con `Ctrl+B`.
- `Ctrl+F` en el editor sigue haciendo Re-Pautado; la búsqueda instantánea usa `Cmd/Ctrl+K` y `Cmd/Ctrl+Shift+F` para evitar conflicto. En el perfil Classic, `Ctrl+K` sigue siendo “Eliminar formato” y la paleta usa `Ctrl+Shift+K`; ver 12.11. **[P]**
- La búsqueda no altera el texto ni el formato si no se confirma.

### 9.4 Modo oscuro

#### 9.4.1 Requisitos

1. Temas: **Claro**, **Oscuro**, **Alto contraste**, **Sistema**.
2. Persistencia por usuario; aplicación inmediata; sin “flash” blanco al arrancar.
3. Tokens de color en CSS variables/Tailwind; no colores hardcodeados.
4. El editor, el gráfico, las tablas, los diálogos y la waveform respetan el tema.
5. **Impresión y exportación siempre en claro** (RTF/PDF), salvo elección explícita.
6. La paleta de colores de personajes se conserva; en modo oscuro se ajusta la luminosidad para contraste, pero el color exportado no cambia.
7. Contraste mínimo AA (4.5:1) en texto normal; foco visible.
8. Tipografía monoespaciada para guión y gráfico; Arial 12 para export legacy.
9. Respeto a `prefers-color-scheme` y `prefers-reduced-motion`.

#### 9.4.2 Compatibilidad

- El color de resaltado del texto (`Ctrl+T/W/Y`) se conserva; el tema no lo reinterpreta.
- El “naranja” del gráfico sigue siendo naranja en pantalla; en RTF con Word se mantiene la advertencia legacy (fondo naranja → rojo).
- Los colores de las marcas ST/VO/R/S/O no dependen del tema.

### 9.5 Atajos configurables

#### 9.5.1 Requisitos

1. **Perfil “MR2 Classic”** por defecto, con todos los atajos del capítulo 3.
2. **Perfil “PAUTA Modern”** opcional (más atajos de edición y navegación).
3. Editor de keymaps por contexto:
   - global;
   - editor de texto;
   - reproductor;
   - gráfico;
   - convocatorias;
   - búsqueda.
4. Detección de conflictos con aviso y opción de reasignar.
5. Importar/exportar keymap JSON; restablecer por contexto o todo.
6. Búsqueda de comandos por nombre (“Insertar take”, “Offset”…).
7. Mostrar el atajo en menús, tooltips y command palette.
8. Soporte de teclado numérico, F1-F12, Ctrl/Shift/Alt/Meta, combinaciones de dos teclas.
9. No permitir atajos que rompan la accesibilidad del sistema (reservados).
10. Los atajos clásicos no se pueden eliminar del perfil Classic sin confirmación.

#### 9.5.2 Modelo de datos

```json
{
  "version": 1,
  "profile": "pauta-studio",
  "bindings": [
    { "command": "take.cut", "context": "editor", "keys": ["Numpad0"] },
    { "command": "take.mode.cycle", "context": "editor", "keys": ["F2"] },
    { "command": "search.instant", "context": "global", "keys": ["Ctrl+K"] }
  ]
}
```

- El motor de keymaps resuelve por contexto y prioridad.
- En macOS se muestra `Cmd` pero se acepta `Ctrl` para compatibilidad con el flujo MR2 (opción “tratar Ctrl como Cmd”).
- Los atajos de sistema (copiar/pegar) se mapean a los nativos, pero se conserva `Ctrl+C/X/V/Z` como alias configurable.

#### 9.5.3 Compatibilidad

- Al abrir un proyecto legacy, se carga el perfil Classic.
- En Classic, `Ctrl+K` se mantiene como “Eliminar formato” y `search.instant` usa `Ctrl+Shift+K`; en Studio, `Ctrl+K`/`Cmd+K` abre la paleta (ver 12.11).
- El usuario puede cambiar a Modern sin perder el Classic.
- Los atajos de la botonera en pantalla siguen funcionando con ratón.

### 9.6 Otras mejoras modernas

| Mejora | Descripción | Compatibilidad |
|---|---|---|
| **Historial y snapshots** | Cada guardado crea un snapshot con diff; recuperación de versiones. | No sustituye `Backups`; lo complementa. |
| **Undo/redo ilimitado** | Pila por documento con agrupación por operación; incluye cambios de formato. | `Ctrl+Z` sigue igual. |
| **Recuperación ante cierre** | Journal de cambios y restauración al abrir. | No bloquea el arranque. |
| **Panel de proyecto** | Dashboard con estado, takes, personajes, convocatorias y avisos. | Opcional. |
| **Multi-monitor** | Vídeo/gráfico en ventana secundaria, siempre encima, pantalla completa. | La ventana principal conserva el layout clásico. |
| **High-DPI** | Escalado nativo en Windows/macOS; iconos vectoriales. | — |
| **Accesibilidad** | Navegación por teclado, foco visible, lector de pantalla, alto contraste. | No altera atajos. |
| **Internacionalización** | Español por defecto; estructura i18n para otros idiomas. | Términos legacy se conservan en español en el perfil Classic. |
| **Exportaciones modernas** | PDF, XLSX, CSV, JSON, PNG; mantener XLM/SRT/BMP legacy. | Nombres legacy opcionales. |
| **Plugins** | API para Lhex/Ajuste y extensiones; sandbox. | Plugins legacy se simulan/integran. |
| **Convocatorias masivas** | Calendario, duplicar semana, plantillas, validación de conflictos. | Misma semántica de takes/horas. |
| **Notificaciones** | Avisos de backups, conflictos, exportaciones, errores de formato. | Se pueden ocultar como en legacy. |
| **Privacidad** | Sin telemetría por defecto; opt-in; datos locales. | — |
| **Rendimiento** | Apertura de 5 000 takes < 1 s; búsqueda < 50 ms; gráfico < 2 s. | — |

**No objetivos [P]:** cambiar el modelo de conteo, eliminar las marcas de sala, sustituir el formato de texto por un modelo propietario, forzar conexión a Internet o replicar la activación demo/alquiler de MR2. PAUTA funciona localmente y no requiere licencia online.

### 9.7 Invariantes de compatibilidad

Estos puntos **no** pueden cambiar en v2:

1. `*PERSONAJE*` + TAB + texto.
2. Cabecera `TAKE #n` + TC.
3. `--[CA-SE]--`.
4. `*SUBTÍTULO*` + TC IN/OUT + textos.
5. Marcas `(ON)`, `(OFF)`, `(G)`, `(GS)`, `(CP)`, `(DE)`, `(AD LIBS)`, `(P)`, `(TLF)`, `(FILTR)`, `(TAP)`, `(TV)`, `(RADIO)`, `(SORBE)`, `(BESO)`, `(GRITO)`, `(RESP)`, `(SILBA)`, `(ORIGINAL)`, `/`.
6. Un take por personaje y bloque (no takes dobles).
7. `ST`/`VO`/`R`/`S` no cuentan para el actor; `O` sí.
8. Nombres exactos de subtítulos y comparación case-sensitive.
9. 2 bancos × 22 atajos + 4 macros.
10. `settings` de 59 valores y `Actores.txt` de una línea por actor.
11. Semántica de convocatorias: takes restantes, un actor por convocatoria activa, mañana/tarde, sala/técnico.
12. DubCard de 4-10 actores ordenados por takes.

### 9.8 Importación moderna: `.srt` y `.docx`

Los importadores v2 son **no destructivos**: siempre trabajan sobre una copia, muestran una previsualización con recuento y escriben el guion resultante solo al confirmar. Nunca sobrescriben el archivo original sin crear un `.bak` fechado.

#### 9.8.1 Importador `.srt`

**Objetivo:** convertir un archivo de subtítulos en líneas `*SUBTÍTULO*` compatibles con la exportación legacy, o en diálogo de proyecto cuando el SRT ya está segmentado por personaje.

**Lectura tolerante:**

- Codificación: UTF-8 con/sin BOM, CP1252 y UTF-16 con BOM. Si la detección es ambigua, se ofrece elegir.
- Fin de línea: CRLF, LF o CR.
- Estructura de cue: índice opcional, línea de tiempos `HH:MM:SS,mmm --> HH:MM:SS,mmm` (se acepta `.` como separador de milisegundos), texto de una o varias líneas, línea vacía de cierre.
- Se ignoran etiquetas HTML (`<i>`, `<b>`, `<font>`) para el texto plano, pero se conserva la intención en el informe (p. ej. `cursiva detectada en 12 cues`).
- Se aceptan cue settings tras el tiempo (`align:start position:10%`); se descartan con aviso, no rompen el parse.
- Cues solapados, duración cero o tiempos invertidos se listan como incidencias y se pueden omitir, corregir o importar tal cual.

**Diálogo de importación:**

| Campo | Defecto | Regla |
|---|---|---|
| Personaje destino | `SUBTÍTULO` | Debe existir en la lista F3 de subtítulos o se añade con confirmación. |
| Idioma | Original / Traducción | Decide en qué campo del formato cae el texto. |
| Separador de idiomas | Barra vertical (`&#124;`) o línea en blanco | Si el cue contiene dos idiomas, se parte por el separador elegido. |
| Framerate destino | El del proyecto | Si el SRT está a 23.976/24/25/29.97/30, se convierte a frames del proyecto. |
| Offset | `00:00:00:00` | Se suma a todos los TC; admite valores negativos. |
| Redondeo | Al frame más cercano | Se avisa si la desviación supera 1 frame. |
| Duración mínima/máxima | 1 s / 10 s | Solo avisa; no recorta automáticamente. |
| Caracteres por línea | 42 (aviso) / 60 (duro) | Se muestran las líneas que exceden. |
| Fusionar cues contiguos | No | Si el hueco es < 2 frames y mismo personaje, opción de fusionar. |
| Eliminar cues vacíos | Sí | No genera líneas vacías. |

**Salida canónica:**

```text
*SUBTÍTULO*	00:44:25:00 / 00:44:27:00 / Texto original / Texto traducido
```

Si solo hay un idioma, se emite la forma de una línea que luego consume el exportador SRT:

```text
*SUBTÍTULO*	00:44:25:00 / 00:44:27:00 / Texto
```

**Reglas:**

1. El TC de salida se calcula desde el inicio del cue; si el SRT no trae salida, `TC_OUT = TC_IN + duración` o `+2 s` según la opción legacy.
2. La conversión ms → frames usa aritmética racional (`fps_num/fps_den`), nunca `f64` acumulado.
3. Los cues se ordenan por TC de entrada; si el archivo venía desordenado, se avisa.
4. Se detectan duplicados exactos (mismo TC IN/OUT y texto) y se ofrece deduplicar.
5. El informe final muestra: cues leídos, importados, omitidos, fusionados, duplicados, fuera de rango y avisos de longitud.
6. La importación puede volcar a un proyecto nuevo o insertar al final del guion actual; en este segundo caso se abre un take nuevo por cue o un bloque de subtítulos, a elección.

#### 9.8.2 Importador `.docx`

**Objetivo:** aceptar guiones modernos en Word sin obligar a guardar como RTF, manteniendo la estructura de personaje + diálogo.

**Tecnología:** lectura OOXML directa (`word/document.xml`, `styles.xml`, `numbering.xml`, `settings.xml`), sin depender de Word instalado. ZIP validado contra bombas de descompresión y XML externo (XXE deshabilitado).

**Detección de personajes (por orden de prioridad, configurable):**

1. Párrafo con estilo cuyo nombre contenga `Personaje`, `Character`, `Speaker` o `Diálogo`.
2. Párrafo en negrita y/o mayúsculas, corto (≤ 35 caracteres), sin puntuación final, seguido de párrafo de diálogo.
3. Párrafo que termina en `:` y es corto.
4. Línea con `PERSONAJE<TAB>Texto`.
5. Lista explícita de nombres proporcionada por el usuario o tomada de `Actores.txt`/personajes del proyecto.

**Transformación:**

- `*PERSONAJE*` + TAB + texto en una sola línea si el párrafo de diálogo es único.
- Si hay varios párrafos de diálogo seguidos, se conservan como líneas siguientes, sin repetir el personaje (compatible con la lectura tolerante de 2.4).
- Negrita/cursiva/subrayado se mapean a formato interno; la exportación legacy puede aplanarlo.
- Saltos de página → línea en blanco; tabulaciones → TAB real; espacios múltiples → se conservan salvo “Forzar restaurar”.
- Tablas: cada fila se convierte en una línea `personaje<TAB>texto` si tiene dos columnas; si tiene más, se avisa y se unen con TAB.
- Encabezados/pies se ignoran por defecto (opción de importarlos como comentarios).
- Imágenes, comentarios, notas al pie y control de cambios: se conservan como metadatos o se descartan con aviso; **nunca** se importa texto eliminado visible de Word salvo que el usuario lo pida.

**Diálogo de importación:**

- Mapa de estilos → personaje / diálogo / acotación / ignorar.
- Lista de personajes detectados con recuento de intervenciones; posibilidad de renombrar y unificar.
- Opciones: eliminar líneas vacías, reparar asteriscos, aplicar “Forzar restaurar”, convertir a Arial 12, ajustar a 60 caracteres, importar notas.
- Previsualización lado a lado (DOCX original renderizado como texto vs. guion MR2 resultante) y recuento de takes/líneas/personajes.
- Al confirmar: se crea `.mr2x` nuevo o se inserta en el proyecto actual; se guarda una copia del `.docx` como asset de referencia.

**Criterios de aceptación:**

- Un DOCX de 120 páginas se importa en < 5 s y no bloquea la UI.
- No se pierde texto: la suma de caracteres importados coincide con la del documento (salvo elementos ignorados, que se reportan).
- Los personajes con acentos y ñ se conservan en CP1252 y UTF-8.
- El resultado se puede abrir en el editor, pautar y exportar sin errores.

### 9.9 Exportación moderna: PDF de atril, Excel y CSV

#### 9.9.1 PDF de atril

**Uso:** guion impreso para el atril del actor/director, legible en papel y en tablet.

**Especificación:**

| Aspecto | Defecto | Opciones |
|---|---|---|
| Tamaño | A4 vertical | A4, Letter, A3, media carta. |
| Márgenes | 18 mm | 12-30 mm; margen de encuadernación. |
| Tipografía | `Courier Prime` 12 pt | 10-16 pt; `JetBrains Mono` alternativa. |
| Interlineado | 1.35 | 1.1-1.8. |
| Columnas | 1 | 1 o 2 (atril de pasillo). |
| Ancho de línea | 60 caracteres | 50-70; guía visible solo en pantalla. |
| Cabecera | Proyecto, título, fecha, página | Activable; texto libre; logo opcional. |
| Pie | `PAU·TA · <proyecto> · pág. N/M` | Activable. |
| Takes | Cabecera destacada, TC en negrita | Numeración, TC, personaje en versalitas. |
| Color | Blanco y negro | Color de personajes opcional; nunca depende del tema oscuro. |
| Marcas | Texto literal del guion | Resaltado opcional de `(ON)`, `(OFF)`, etc. |
| Saltos | Nunca partir un take entre páginas si cabe | Permitir partir si el take supera una página. |
| Numeración | Página X de Y | Desde 1 o continuación. |
| PDF | PDF 1.7, fuentes embebidas | PDF/A-2b opcional. |

**Reglas de composición:**

1. La fuente se embebe (subset) para que el PDF sea idéntico en macOS/Windows.
2. El texto del guion se toma del documento, no de una copia HTML; los TAB se traducen a sangría fija.
3. Un take se mantiene unido mientras quepa en una página; si no, se parte con la cabecera repetida y `(cont.)`.
4. Las líneas de personaje no se separan de su primera línea de diálogo (viuda/huérfana).
5. Los subtítulos y marcas se imprimen como texto; no se convierten en widgets.
6. El PDF se genera en Rust (`printpdf`/`typst`) de forma determinista; la UI solo previsualiza el resultado.
7. Nombres: `<proyecto> - ATRIL.pdf`, `<proyecto> - ATRIL - <personaje>.pdf` si se filtra por personaje.
8. Se puede exportar solo un rango de takes, un personaje, un rollo o la selección.

**Criterios de aceptación:**

- 300 páginas en < 10 s en segundo plano, con progreso cancelable.
- Búsqueda de texto en el PDF funciona (fuente embebida y texto real, no imagen).
- Impresión en láser B/N sin pérdida de contraste.
- El PDF no incluye el tema oscuro ni colores de interfaz.

#### 9.9.2 Excel (`.xlsx`) y CSV

**Motor:** `rust_xlsxwriter` en Rust; CSV con escritura propia y control de BOM/separador.

**Libro Excel multi-hoja:**

| Hoja | Contenido |
|---|---|
| `Proyecto` | Título, ayudante, director, ajustador, traductor, mezclador, fps, TC inicio, fecha. |
| `Takes` | Nº, revisión, TC, frames, rollo, personajes, líneas, marcas, estado. |
| `Estadillo` | Personaje, actor, takes totales, pendientes, % del total. |
| `Por actor` | Actor, takes, personajes, %; orden descendente. |
| `Por color` | Color, takes, personajes, %. |
| `Por rollo` | Rollo/bobina, takes, personajes. |
| `Convocatorias` | Fecha, turno, sala, técnico, actor, personaje, takes, hora inicio/fin. |
| `Subtítulos` | TC IN, TC OUT, original, traducción, duración. |
| `Revisiones` | Take base, revisión, TC, estado, sustituye a, fecha. |

**Reglas:**

- Encabezados congelados, autofiltro, anchos calculados y formato de TC como texto para no perder frames.
- Fórmulas no imprescindibles; los valores se escriben calculados para que el archivo sea estable.
- Números con locale español (`;` como separador de CSV, coma decimal solo en campos numéricos).
- CSV: UTF-8 con BOM por defecto para Excel en Windows; opción CP1252 y separador `,`/`;`/TAB.
- Nombres legacy opcionales: `<proyecto> GRAFICO Excel(XLM).xlm`, `<proyecto> SUBTITULOS(XLM).xlm`.
- El XLM legacy solo se genera si el usuario lo pide; no se usa como formato interno.

**Criterios de aceptación:**

- Abre en Excel 2016+, LibreOffice y Numbers sin avisos de reparación.
- Los TC se muestran completos y no se reinterpretan como horas.
- 5 000 takes se exportan en < 3 s.
- Los totales del Excel coinciden exactamente con el Estadillo en pantalla.

### 9.10 Takes de revisión (`14A`, `14B`)

MR2 clásico no documenta takes de revisión. PAU·TA añade una sintaxis **retrocompatible** para el trabajo real de sala, donde un take se repite o se corrige y conviene conservar la trazabilidad sin romper la numeración.

#### 9.10.1 Sintaxis

```text
-----------------------------------------------------------------------------------
TAKE #14
01:12:30
*MARTA*	Texto original.

-----------------------------------------------------------------------------------
TAKE #14A
01:18:05
*MARTA*	Texto corregido.
```

- `TAKE #<base><sufijo>`: base entera ≥ 1, sufijo de una a tres letras mayúsculas `A`…`Z` (`14A`, `14B`, `14AA` solo si se agotan las 26).
- No hay espacio entre el número y el sufijo.
- El sufijo vacío es el take base; `14` y `14A` son takes distintos pero **vinculados**.
- El TC de la revisión es propio; no se deriva automáticamente del base.
- El parser legacy acepta `TAKE #14A` como cabecera válida (extensión); si se exporta a MR2 estricto, se avisa de que el sufijo no será entendido y se ofrece: (a) conservarlo, (b) convertirlo en un take nuevo `15`, o (c) exportar solo la revisión efectiva con numeración limpia.

#### 9.10.2 Modelo de datos

```text
Take {
  id, proyecto_id,
  base_numero: u32,          // 14
  revision: Option<String>,  // None, "A", "B"...
  clave: String,             // "14", "14A", "14B"
  tc, frames, rollo, orden,
  estado: Base | Vigente | Sustituido,
  sustituye_a: Option<TakeId>,
  fecha_revision: Option<DateTime>,
  notas: Option<String>
}
```

- `clave` es única por proyecto.
- `orden` respeta el orden del documento: `14`, `14A`, `14B`, `15`…
- `sustituye_a` forma una cadena: `14A → 14`, `14B → 14A`.
- El take base no se borra al crear una revisión; se marca `Sustituido` y se conserva para histórico, diff y auditoría.

#### 9.10.3 Operaciones

| Operación | Atajo | Comportamiento |
|---|---|---|
| Crear revisión | `Cmd/Ctrl+Shift+R` | Duplica el take activo (texto y personajes), crea el siguiente sufijo libre, abre el TC para asignarlo y marca el anterior como sustituido. |
| Crear revisión en blanco | `Cmd/Ctrl+Alt+R` | Igual, sin duplicar texto. |
| Promover revisión | — | Convierte `14B` en el take vigente; `14A` queda sustituido. |
| Comparar con base | `Cmd/Ctrl+Shift+D` | Diff lado a lado texto base vs. revisión. |
| Deshacer revisión | `Cmd/Ctrl+Z` | Revierte la creación y restaura el estado anterior; no borra el texto. |
| Eliminar revisión | — | Solo si no está referenciada en convocatorias; pide confirmación y conserva snapshot. |

**Recálculo automático:** cualquier cambio en el texto, TC, personajes o estado de una revisión dispara el recálculo de:

1. takes efectivos del personaje;
2. totales del gráfico y estadillo;
3. takes pendientes de convocatorias;
4. contadores de la barra de estado;
5. índice de búsqueda.

El recálculo es incremental (solo el take y sus agregados), transaccional y con debounce de 50 ms; nunca bloquea la escritura.

#### 9.10.4 Políticas de cómputo

La revisión plantea una decisión de producción. PAU·TA la hace explícita y configurable por informe:

| Política | Takes que cuentan | Uso |
|---|---|---|
| `latest` (defecto) | Si no hay revisión, cuenta el take base; si hay revisiones, solo cuenta la última vigente. El base y las revisiones antiguas no cuentan. | Producción y convocatorias: se graba una vez. |
| `all` | Cada take base y cada revisión cuentan por separado. | Coste/auditoría: refleja todo lo grabado. |
| `base` | Solo el take base cuenta; las revisiones son metadatos. | Compatibilidad estricta con MR2 y proyectos sin revisión. |

Reglas:

1. En `latest`, si `14` está sustituido por `14A`, el gráfico muestra una columna `14` con chip `→14A` y cuenta los personajes de `14A`.
2. En `all`, `14` y `14A` son columnas independientes; se advierte del doble cómputo.
3. Las marcas `ST`/`VO`/`R`/`S`/`O` se heredan al crear la revisión y se pueden cambiar en ella.
4. Las convocatorias usan `latest` por defecto; si un actor ya estaba convocado por el base, la revisión actualiza la asignación en lugar de duplicarla.
5. `Estadillo` muestra una fila de totales y otra de “revisiones” con el desglose; el PDF/Excel indica la política aplicada.
6. El contador de la UI muestra `Takes: 212 · 204 efectivos · 8 revisiones` cuando hay sufijos.

#### 9.10.5 Renumeración e inserción

- **Contar Takes** renumera solo las bases en orden de documento (`1..N`) y arrastra sus sufijos: `14A` sigue siendo `14A` si su base pasa a `15` → `15A`.
- Insertar un take antes de `14` desplaza `14`→`15` y `14A`→`15A`, conservando la relación.
- Un take nuevo sin sufijo después de `14B` se numera `15`; no se reutiliza `14C` salvo que el usuario cree una revisión.
- El offset de TC se aplica a bases y revisiones del rango, cada una con su TC actual.
- La exportación legacy estricta puede “aplanar” revisiones: `14A` → `15`, `14B` → `16`, con renumeración consecutiva y aviso previo.

**Pseudocódigo de recálculo:**

```text
resolver_efectivos(takes, politica):
    agrupar takes por base_numero
    para cada grupo en orden de documento:
        si politica == BASE:
            emitir take con revision == None
        si politica == ALL:
            emitir todos los takes del grupo (base + revisiones)
        si politica == LATEST:
            si el grupo tiene revisiones:
                emitir la revisión con el sufijo lexicográfico mayor
            si no:
                emitir el take base

renumerar(takes):
    nueva_base = 0
    para cada grupo de base en orden de documento:
        nueva_base += 1
        para cada take del grupo:
            take.base_numero = nueva_base   // conserva sufijo y clave relativa
            take.clave = nueva_base + (take.revision o "")
```

El recálculo se ejecuta en una transacción: primero se resuelven los efectivos, después se agregan por personaje/actor/color/rollo y, por último, se publican los contadores. Si una revisión queda huérfana (base eliminada), se bloquea el borrado o se reasigna con confirmación.

#### 9.10.6 Criterios de aceptación

- [ ] `TAKE #14A` se parsea, muestra y exporta sin pérdida.
- [ ] Crear `14A` desde `14` conserva texto, personajes, marcas y TC editable.
- [ ] `latest` no duplica takes en gráfico, estadillo ni convocatoria.
- [ ] `all` duplica conscientemente y lo indica en todos los informes.
- [ ] Cambiar una revisión actualiza contadores y totales en < 50 ms.
- [ ] La renumeración mantiene la relación base↔sufijo.
- [ ] El round-trip de un guion sin revisiones sigue siendo idéntico.

---

## 10. Arquitectura de PAUTA

### 10.1 Workspace

```text
PAUTA/
├── Cargo.toml
├── crates/
│   └── core/                 # Rust puro, sin Tauri/UI
│       ├── src/
│       │   ├── timecode.rs
│       │   ├── parser.rs
│       │   ├── rtf.rs
│       │   ├── breakdown.rs
│       │   ├── production.rs
│       │   ├── graph.rs
│       │   ├── revision.rs
│       │   ├── convocatorias.rs
│       │   ├── dubcard.rs
│       │   ├── settings.rs
│       │   ├── legacy_files.rs
│       │   ├── importers/
│       │   ├── exporter/
│       │   └── search.rs
├── src-tauri/                # comandos IPC, ventanas, sidecars
├── ui/                       # React + TypeScript + Tailwind
├── SPEC.md
└── _referencia_original/
```

### 10.1.1 Identidad visual y assets

- **Nombre comercial:** PAU·TA.
- **Identificador de paquete:** `com.pauta.studio`.
- **Assets de marca:** `PAUTA Studio Assets/` contiene los originales:
  - macOS: `PAUOTA_AppIcon.icns`;
  - Windows: `PAUOTA_AppIcon.ico`;
  - PNG escalados de 16×16 a 1024×1024;
  - `PAUOTA_logo.svg` y `PAUOTA_splash.png`.
- **Destino en el workspace:**
  - `src-tauri/icons/` recibe los iconos nativos y los PNG que Tauri necesita para `.app`/`.dmg` (macOS) y `.msi`/`.exe` (Windows);
  - `ui/public/` recibe logo, splash e iconos usados por la interfaz.
- **Configuración:** `src-tauri/tauri.conf.json` usa `PAUOTA_AppIcon.icns` y `PAUOTA_AppIcon.ico` en `bundle.icon`, junto con los PNG de respaldo. Los instaladores finales deben conservar esos nombres para no romper el pipeline de firma.
- **Regla:** ningún rediseño puede sustituir el logo ni el nombre PAU·TA por un placeholder genérico en las builds de distribución.

### 10.2 Módulos de `crates/core`

| Módulo | Responsabilidad |
|---|---|
| `timecode` | Aritmética exacta, parseo/formato, fps racionales, drop-frame, offset, rangos. |
| `parser` | Lectura/escritura TXT/RTF, gramática, reparación, conteo. |
| `breakdown` | Pautado adaptativo, por personaje, re-pautado, macros de sincronía. |
| `production` | Proyecto, personajes, actores, takes, estadillo, agenda. |
| `graph` | Matriz personaje × take, colores, marcas, totales, reparto automático. |
| `revision` | Claves `14A/14B`, cadena de sustitución, políticas `latest/all/base`, renumeración. |
| `convocatorias` | Cálculos de takes/horas, conflictos, RTF. |
| `dubcard` | Composición de ficha, logo, selección de actores. |
| `settings` | 59 slots, defaults, round-trip. |
| `legacy_files` | Bancos, macros, Actores, `cnv`. |
| `importers` | `.srt` y `.docx` con previsualización, conversión de fps y mapa de estilos. |
| `exporter` | PDF de atril, XLSX, CSV, XLM, SRT, RTF, BMP/PNG, MIDI Lhex, CSV TESI. |
| `search` | Índice FTS5, consultas, filtros. |

**Reglas:** sin dependencias de Tauri/UI en `core`; errores con `thiserror`; nada de `.unwrap()`/`.expect()` en producción; funciones puras y testeables.

### 10.3 Capa Tauri

Comandos IPC propuestos:

```text
project.new / project.open / project.save / project.close / project.info
text.load / text.save / text.repair / text.count / text.autopautado / text.repautado
take.insert / take.cut / take.replace_tc / take.renumber
take.revision.create / take.revision.promote / take.revision.compare / take.revision.list
timecode.sync / timecode.offset / timecode.parse / timecode.format
graph.build / graph.load / graph.save / graph.mark / graph.export
roster.load / roster.save / roster.series
convocatoria.create / convocatoria.assign / convocatoria.remove / convocatoria.export_rtf
dubcard.preview / dubcard.export
settings.load / settings.save
legacy.import / legacy.export
import.srt / import.docx / import.preview
export.pdf / export.xlsx / export.csv / export.srt / export.rtf / export.dubcard
search.query / search.reindex
media.open / media.seek / media.play / media.pause / media.waveform
```

- Cada comando valida rutas y permisos.
- Las operaciones largas emiten eventos de progreso.
- La UI mantiene estado optimista y revierte con error.

### 10.4 Estado y undo

- Documento en memoria con `rope`/`Vec<Line>` y marcas de formato.
- Undo por comandos inversos; agrupación por transacción.
- El guardado crea snapshot y actualiza FTS.
- Los cambios de TC son transaccionales: si falla un take, no se aplica el rango.

### 10.5 Errores y seguridad

- `thiserror` para errores de dominio; `anyhow` en la capa de aplicación.
- Validar rutas (path traversal, symlinks), tamaño de archivos y encoding.
- No ejecutar macros/RTF embebidos.
- Sandbox de plugins.
- Copias de seguridad antes de migrar.

### 10.6 Pruebas

- Unitarias: timecode, parser, conteo, offset, settings, bancos, convocatorias.
- Golden files: textos legacy, `settings`, `1`, `2`, `macros`, `Actores.txt`, `cnv`.
- Snapshot: RTF, XLM/XLSX, SRT, PDF, DubCard.
- Integración: abrir proyecto, pautar, gráfico, convocatoria, exportar.
- E2E UI: flujos clásicos con teclado.
- Rendimiento: 5 000 takes, 1 h de vídeo, 20 000 líneas.
- **Puerta de calidad:** `cargo check --workspace` y `cargo test --workspace` deben pasar antes de cerrar cualquier tarea Rust; sin `.unwrap()`/`.expect()` en producción de `crates/core` ni `src-tauri`.

---

## 11. Criterios de aceptación

### 11.1 Texto

- [ ] Parsea el guión de ejemplo y detecta correctamente takes, personajes y TC.
- [ ] Acepta `HH:MM:SS` y `HH:MM:SS:FF`; conserva frames.
- [ ] Acepta `LF`/`CRLF`, CP1252/UTF-8 y BOM.
- [ ] No pierde líneas desconocidas.
- [ ] Repara asteriscos y tabulaciones sin alterar el resto.
- [ ] F7/F8/F4/F9/F12/F1/F2/F3/F11 funcionan como el manual.
- [ ] El pautado adaptativo respeta longitud, personajes, caracteres y tolerancias.
- [ ] El re-pautado `Ctrl+F` reajusta desde el cursor.
- [ ] Los backups se crean con el nombre y la carpeta legacy.
- [ ] El round-trip de un texto sin cambios es idéntico (modo byte-compatible).

### 11.2 Timecode y offset

- [ ] 23.976, 24, 25, 29.97 y 30 fps dan resultados exactos.
- [ ] Drop-frame y no-drop-frame.
- [ ] Offset positivo/negativo, rollover de 24 h, rango 1..N.
- [ ] El TC mostrado en la barra y en el texto coincide con el vídeo.
- [ ] `F11` va al frame correcto; `F11+PLAY` hace play.
- [ ] No hay deriva tras 1 h de reproducción.

### 11.3 Gráfico y Estadillo

- [ ] Un take por personaje y bloque, no takes dobles.
- [ ] `ST`/`VO`/`R`/`S` no cuentan; `O` sí.
- [ ] Totales por personaje, actor, color y rollo.
- [ ] Orden `TotTk` descendente.
- [ ] Páginas de 49 líneas, ampliables si hay más personajes.
- [ ] Reparto automático mínimo y sin autorrespuesta.
- [ ] Exportación XLM/XLSX y RTF de un personaje.
- [ ] El estadillo incluye las 10 secciones y el tiempo estimado.

### 11.4 Convocatorias

- [ ] Takes restantes = total - asignados.
- [ ] Un actor solo en una convocatoria activa; rojo y bloqueo.
- [ ] Varios personajes del mismo actor se suman.
- [ ] Hora de fin recalculada al cambiar takes/hora.
- [ ] RTF con cabecera, turno, sala, técnico y rangos de takes.
- [ ] Guardado en `CONVOCATORIAS` con la jerarquía acordada.
- [ ] Barra de uso de sala.

### 11.5 DubCard

- [ ] 4-10 actores ordenados por takes descendente.
- [ ] Título, personajes, actores, director, traductor, mezclador y logo.
- [ ] BMP legacy + PNG/PDF modernos.
- [ ] Logo 560×160.

### 11.6 Archivos legacy

- [ ] `settings` de 59 valores, incluido el multilínea 34.
- [ ] `1`/`2` de 44 valores y 22 slots.
- [ ] `macros` de 4 pares.
- [ ] `Actores.txt` de una línea por actor.
- [ ] `cnv` importado con IDs y campos.
- [ ] Sin reescritura de archivos no modificados.
- [ ] Codificación/CRLF conservados.

### 11.7 v2

- [ ] Waveform y vídeo sincronizados; seek < 150 ms.
- [ ] Búsqueda < 50 ms en 20 000 líneas.
- [ ] Modo oscuro sin pérdida de contraste ni cambios en export.
- [ ] Keymap Classic por defecto, Modern opcional, sin conflictos.
- [ ] Todos los atajos clásicos siguen funcionando.
- [ ] Accesibilidad AA y navegación completa por teclado.

### 11.8 Studio, importadores, exportadores y revisiones

- [ ] Barra lateral con las seis vistas y atajos `Cmd/Ctrl+1…6`.
- [ ] Paleta `Cmd+K`/`Ctrl+K` con prefijos y ejecución sin ratón.
- [ ] Contador en vivo exacto (takes, efectivos, revisiones, líneas, diálogo, personajes).
- [ ] `TAKE #14A/14B` parseado, contado y exportado según la política elegida.
- [ ] Importación `.srt` con conversión de fps, offsets y previsualización.
- [ ] Importación `.docx` sin pérdida de texto y con mapa de estilos.
- [ ] PDF de atril con fuentes embebidas y sin cortar takes.
- [ ] XLSX/CSV con totales idénticos al Estadillo.
- [ ] macOS `.dmg` universal firmado y notarizado.
- [ ] Windows `.msi` y `.exe` firmados, con asociaciones de archivo.

---

## 12. Interfaz PAU·TA Studio

Esta sección es normativa para la capa visual. El objetivo es una **mesa de estudio audiovisual**: densa en información, silenciosa en decoración, cómoda durante ocho horas y completamente manejable por teclado. La interfaz no puede alterar el modelo de datos ni las reglas de cómputo de los capítulos 2-8.

### 12.1 Principios de diseño

1. **El guion es el protagonista.** El texto ocupa el mayor espacio útil; los paneles secundarios se pliegan.
2. **Oscuro por defecto, claro de trabajo.** El tema oscuro reduce fatiga en sala; el claro imita el papel de atril y se usa para revisar e imprimir.
3. **Densidad profesional.** Tres densidades: `Compacta` (atril, 28 px de fila), `Cómoda` (defecto, 34 px) y `Presentación` (44 px, para pantallas táctiles o demos).
4. **Teclado primero.** Toda acción tiene atajo y toda vista se alcanza con `Cmd/Ctrl+1…6`. El ratón es una alternativa, no un requisito.
5. **Sin modales innecesarios.** Los diálogos se reservan para operaciones destructivas, importación/exportación y configuración. El resto ocurre en paneles laterales, popovers y la paleta de comandos.
6. **Estado siempre visible.** Guardado, sincronía, TC, fps, takes, líneas y conflictos viven en la barra superior o inferior, nunca escondidos.
7. **Compatibilidad visual con MR2.** Las etiquetas clásicas (`PEGAR TAKE`, `SOLO TC`, `REPLACE TC`, `El Gráfico`, `Estadillo`) se conservan en el perfil Classic; el perfil Studio puede usar nombres más claros con el alias clásico en el tooltip.
8. **Offline y local.** Fuentes, iconos y assets se empaquetan; ninguna vista depende de una CDN.

### 12.2 Shell de aplicación y navegación

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ ① Barra de título   PAU·TA   Proyecto ▾   ● Sin guardar   TC 01:12:30:12     │
│                                                                 25 fps · OK  │
├──────────────┬───────────────────────────────────────────────┬───────────────┤
│ ② Navegación │ ③ Espacio de trabajo                          │ ④ Inspector   │
│              │                                               │               │
│  Editor      │                                               │  Take #14A    │
│  El Gráfico  │              vista activa                     │  TC 01:18:05  │
│  Estadillo   │                                               │  Personajes   │
│  Convocat.   │                                               │  Notas        │
│  DubCard     │                                               │  Revisiones   │
│  Ajustes     │                                               │               │
│              │                                               │               │
│  ─────────   │                                               │               │
│  Proyecto    │                                               │               │
│  Tema        │                                               │               │
├──────────────┴───────────────────────────────────────────────┴───────────────┤
│ ⑤ Estado   Takes 212 · 204 efectivos · 8 rev. · Líneas 3.481 · 12 personajes │
└──────────────────────────────────────────────────────────────────────────────┘
```

**① Barra de título / proyecto**

- Nombre del producto y del proyecto; menú `Proyecto` (Nuevo, Abrir, Guardar, Guardar como, Importar, Exportar, Cerrar).
- Indicador de guardado: punto ámbar `● Sin guardar`, check `✓ Guardado`, spinner `Guardando…`, error `⚠ Error al guardar`.
- TC grande en monoespaciada tabular, con frames y fps; badge `SINCRO OK` / `NO SINCRO`.
- Botón de reproducción rápida y medidor de audio cuando hay vídeo.
- En macOS, respetar el `traffic light` inset; en Windows, botones nativos o `decorations: false` con controles propios accesibles.

**② Barra lateral de navegación**

| Vista | Icono | Atajo | Contenido | Badge |
|---|---|---|---|---|
| **Editor / Vídeo** | `PenLine` | `Cmd/Ctrl+1` | Guion, takes, reproductor, waveform, Inspector. | Takes sin TC. |
| **El Gráfico** | `Grid3X3` | `Cmd/Ctrl+2` | Matriz personaje × take, colores, Cast. | Personajes sin actor. |
| **Estadillo** | `Table2` | `Cmd/Ctrl+3` | Las 10 secciones, KPIs, tiempo estimado. | — |
| **Convocatorias** | `CalendarDays` | `Cmd/Ctrl+4` | Agenda, actores, salas, RTF. | Conflictos. |
| **DubCard** | `IdCard` | `Cmd/Ctrl+5` | Ficha, logo, actores 4-10. | — |
| **Ajustes** | `Settings2` | `Cmd/Ctrl+6` (alias `Cmd/Ctrl+,`) | Preferencias, legacy, atajos, temas. | — |

- Ancho expandido 232 px; colapsado 64 px (solo iconos con tooltip). Se recuerda por usuario.
- La vista activa se marca con una barra dorada de 2 px y fondo `surface-2`; el foco de teclado es independiente del estado activo.
- Los badges son contadores pequeños, no puntos sin explicación; tienen `aria-label` (“3 takes sin código de tiempo”).
- Al pie: selector de proyecto reciente, estado de licencia local (no aplica), conmutador de tema y ayuda (`?`).
- La navegación conserva el estado de cada vista (scroll, filtro, selección) al cambiar; `Cmd/Ctrl+Shift+[` y `]` recorren el historial de vistas.

**③ Espacio de trabajo**

- Cada vista ocupa todo el alto disponible y gestiona su propio scroll; el shell no scrollea.
- Los paneles laterales (Inspector, rail de takes, media) son redimensionables con tirador de 4 px y doble clic para restablecer.
- Guardar layout por proyecto y por usuario; botón “Restablecer layout”.
- Zona segura para `titleBarStyle: Overlay` en macOS.

**④ Inspector contextual**

- Muestra propiedades de la selección: take, personaje, actor, convocatoria, celda del gráfico o campo de ajustes.
- Secciones colapsables; sin formularios gigantes.
- Acciones rápidas: crear revisión, ir a TC, asignar actor, copiar personaje, marcar ST/VO/R/S/O.
- Si no hay selección, muestra un resumen del proyecto y avisos accionables.

**⑤ Barra de estado**

- Contadores en tiempo real (12.12), selección, encoding, fps, estado de la caché de waveform, versión.
- Mensajes no intrusivos: “Backup creado 12:30”, “3 takes sin TC”, “Exportación completada · Abrir carpeta”.
- `aria-live="polite"` solo para mensajes, no para cada pulsación.

### 12.3 Sistema visual: temas y tokens

La estética es **estudio nocturno**: grafito, acero y un acento latón cálido. No es “cyberpunk”: nada de neones, glassmorphism excesivo ni degradados llamativos. El vídeo y los colores de personaje son los únicos elementos saturados.

#### 12.3.1 Tokens de color (tema oscuro `studio-dark`)

| Token | Valor | Uso |
|---|---|---|
| `--pt-canvas` | `#0A0C0F` | Fondo de la ventana. |
| `--pt-surface-1` | `#111419` | Shell, barra lateral. |
| `--pt-surface-2` | `#171C23` | Paneles, tarjetas. |
| `--pt-surface-3` | `#1F2630` | Hover, campos, filas alternas. |
| `--pt-surface-4` | `#28313D` | Activo, selección suave. |
| `--pt-border` | `#2C3542` | Bordes de 1 px. |
| `--pt-border-strong` | `#3B4655` | Separadores y foco secundario. |
| `--pt-text` | `#F4F6F8` | Texto principal. |
| `--pt-text-2` | `#AAB4C0` | Texto secundario. |
| `--pt-text-3` | `#71808F` | Metadatos, placeholders. |
| `--pt-accent` | `#D9B56B` | Acento latón, acción primaria. |
| `--pt-accent-hover` | `#E8C987` | Hover del acento. |
| `--pt-accent-ink` | `#17120A` | Texto sobre acento. |
| `--pt-success` | `#52C08A` | Guardado, convocatoria confirmada. |
| `--pt-warning` | `#E2A24C` | Sin TC, conflicto leve, backup. |
| `--pt-danger` | `#E5675D` | Error, take duplicado, conflicto. |
| `--pt-info` | `#5CA8E8` | Información, barra de sala. |
| `--pt-take` | `#7E9CF7` | Marcador de take normal. |
| `--pt-revision` | `#B98CF2` | Takes de revisión (`14A`). |
| `--pt-record` | `#E5484D` | Grabación / playhead activo. |
| `--pt-focus` | `#F0CB83` | Anillo de foco de 2 px. |

#### 12.3.2 Tokens de color (tema claro `studio-light`)

| Token | Valor | Uso |
|---|---|---|
| `--pt-canvas` | `#F3F0E9` | Fondo papel cálido. |
| `--pt-surface-1` | `#FBF9F3` | Shell. |
| `--pt-surface-2` | `#FFFFFF` | Paneles. |
| `--pt-surface-3` | `#EDE8DE` | Hover, filas alternas. |
| `--pt-surface-4` | `#E2DCCF` | Selección suave. |
| `--pt-border` | `#D8D1C4` | Bordes. |
| `--pt-border-strong` | `#BFB5A3` | Separadores. |
| `--pt-text` | `#1A1C20` | Texto principal. |
| `--pt-text-2` | `#5E6672` | Secundario. |
| `--pt-text-3` | `#7C8490` | Metadatos. |
| `--pt-accent` | `#8C6B24` | Acento sobre papel. |
| `--pt-accent-hover` | `#6F5317` | Hover. |
| `--pt-accent-ink` | `#FFFDF6` | Texto sobre acento. |
| `--pt-success` | `#1F7A54` | Éxito. |
| `--pt-warning` | `#9A6414` | Aviso. |
| `--pt-danger` | `#B23A32` | Error. |
| `--pt-info` | `#23669E` | Información. |

**Reglas:**

- Los colores de personaje son una **paleta fija independiente del tema**: verde `#3FAE6A`, rojo `#D9534F`, azul `#3E7BD6`, amarillo `#D9A521`, cyan `#2FA8B8`, magenta `#B052C0`, naranja `#D97A2B`, violeta `#6C5CE7`. Se ajusta la luminosidad solo para el texto sobre fondo, nunca el color exportado.
- El tema oscuro no puede usar negro puro `#000` ni blanco puro `#FFF` en superficies grandes.
- El contraste mínimo es AA (4.5:1) para texto normal y 3:1 para texto grande/iconos.
- La impresión y el PDF usan siempre `studio-print` (fondo blanco, texto negro), nunca los tokens de pantalla.
- El cambio de tema no reinicia la app ni recarga el documento; se aplica en < 100 ms y sin flash.
- `prefers-color-scheme` selecciona el tema inicial solo si el usuario eligió “Sistema”.
- `prefers-reduced-motion` desactiva transiciones no esenciales.

#### 12.3.3 Elevación, radios y espaciado

| Token | Valor |
|---|---|
| `--pt-radius-sm` | 4 px |
| `--pt-radius-md` | 8 px |
| `--pt-radius-lg` | 12 px |
| `--pt-radius-xl` | 16 px |
| `--pt-shadow-1` | `0 1px 2px rgb(0 0 0 / 35%)` |
| `--pt-shadow-2` | `0 8px 24px rgb(0 0 0 / 35%)` |
| `--pt-shadow-3` | `0 24px 64px rgb(0 0 0 / 45%)` |
| `--pt-space-1` | 4 px |
| `--pt-space-2` | 8 px |
| `--pt-space-3` | 12 px |
| `--pt-space-4` | 16 px |
| `--pt-space-6` | 24 px |
| `--pt-space-8` | 32 px |
| `--pt-space-12` | 48 px |

- Rejilla base de 4 px; los paneles usan 12/16 px de padding.
- Bordes de 1 px; prohibido doble borde + sombra en la misma tarjeta.
- Los diálogos usan `shadow-3` y fondo `surface-1`; la paleta de comandos usa `surface-2` con backdrop `rgb(0 0 0 / 55%)` y `blur(8px)`.
- Animaciones: 120 ms para hover, 180 ms para paneles, 240 ms para diálogos; `ease-out` y sin rebotes.

### 12.4 Tipografía

| Rol | Fuente | Tamaño / interlineado | Detalle |
|---|---|---|---|
| UI general | `Inter` (fallback system-ui) | 13 px / 1.45 | Pesos 400, 500, 600. |
| Títulos de vista | `Inter` 600 | 20 px / 1.2 | Tracking -0.01em. |
| Guion / atril | `Courier Prime` | 13.5 px / 1.55 | Perfil Studio; 60 caracteres por línea; `font-variant-ligatures: none`. |
| Guion Classic MR2 | `Arial` | 16 px / 1.7 | Perfil Classic; nombres en peso normal, `TAKE #` y TC en negrita; texto negro sobre blanco. |
| El Gráfico | `JetBrains Mono` | 11 px / 1.2 | Celdas y totales tabulares. |
| El Gráfico Classic | `Arial` + mono | 11-12 px / 1.2 | Tabla de personajes y encabezados; números de take en mono 8 px. |
| Timecode | `JetBrains Mono` | 13-28 px | `font-variant-numeric: tabular-nums`; nunca proporcional. |
| Metadatos | `Inter` 500 | 11 px / 1.3 | Mayúsculas solo en etiquetas cortas, tracking 0.04em. |
| Botones | `Inter` 500 | 13 px | Sin mayúsculas forzadas. |

**Reglas:**

- `Courier Prime` se usa en el editor, el PDF de atril y la vista de lectura. `JetBrains Mono` se usa en el gráfico, TC, contadores y datos tabulares. La UI no usa monoespaciada salvo para datos.
- Las fuentes se cargan localmente (`woff2` en `ui/public/fonts/`), con `font-display: swap` y fallback medido para evitar saltos de layout.
- El editor respeta el ancho de 60 caracteres; la guía de margen es una línea vertical tenue, desactivable.
- No se usan más de tres pesos por vista.
- Los nombres de personaje se muestran en mayúsculas (como en el guion), pero se almacenan tal cual.

### 12.5 Vista Editor / Vídeo

Es la vista principal y debe permitir el flujo clásico completo sin cambiar de pantalla.

**Distribución por defecto (≥ 1280 px):**

```text
┌───────────────┬──────────────────────────────────────────────┬──────────────────┐
│ Rail de takes │ Guion                                        │ Vídeo + waveform │
│ 232 px        │ flexible, mín. 520 px                        │ 380-520 px       │
│               │                                              │                  │
│ #1  01:00:12  │  ── TAKE #1 ──────────────── 01:00:12        │  [ vídeo ]       │
│ #2  01:00:25  │  *NATALIE*   El avión está a punto…          │                  │
│ #3  01:00:41  │  *SASHA*     Lo esperaremos…                 │  ~~~~ waveform ~~ │
│ #14 01:12:30  │                                              │  ▮ marcadores    │
│ #14A 01:18:05 │  ── TAKE #2 ──────────────── 01:00:25        │                  │
│               │  *JACK*      ¿Dónde está el equipaje?        │  ▶ 01:12:30:12   │
└───────────────┴──────────────────────────────────────────────┴──────────────────┘
```

- **< 1280 px:** el vídeo pasa a un panel inferior colapsable; el rail se reduce a 64 px.
- **< 1024 px:** el rail se oculta tras un botón; el Inspector se convierte en drawer.
- **Modo enfoque (`Cmd/Ctrl+Shift+Enter`):** oculta rail, vídeo e Inspector; solo guion y barra de estado.
- **Modo lectura:** oculta cursores de edición y herramientas; tipografía de atril; útil para director.

#### 12.5.1 Rail de takes

- Lista virtualizada de cabeceras: número, sufijo de revisión, TC, personajes (chips de color), estado (`sin TC`, `pendiente`, `grabado`, `revisión`).
- Cabecera fija con búsqueda y filtros: `Todos`, `Sin TC`, `Revisiones`, `Personaje…`, `Rollo…`.
- La selección del rail sincroniza scroll y cursor del guion; el take activo se resalta con banda dorada.
- Arrastrar un take **no reordena** el documento en modo normal (el orden es el texto); en modo “Planificación” se permite reordenar y se avisa de que cambia la numeración.
- Menú contextual: Crear revisión, Duplicar, Ir a TC, Copiar personaje, Marcar grabado, Exportar take.
- Badge de revisión `A` en violeta; al pasar el ratón, tooltip “Revisión de 14 · sustituye a 14”.

#### 12.5.2 Lienzo de guion

- Editor basado en **CodeMirror 6** con modo de lenguaje MR2 propio y decoraciones; nunca `contenteditable` casero.
- El texto subyacente es exactamente el del documento (TAB, espacios, CRLF interno); las decoraciones no alteran el valor.
- Tokens visuales:
  - cabecera de take: banda `surface-3`, número en latón, TC en JetBrains Mono;
  - personaje: versalitas/negrita suave en latón claro, sin cambiar el texto;
  - TC: fondo tenue, monoespaciado, clic para ir al vídeo;
  - marcas `(ON)`, `(OFF)`, etc.: chip discreto con tooltip, editable como texto;
  - subtítulos: chip `SUB`;
  - `--[CA-SE]--`: separador visual con línea y etiqueta “Cambio de secuencia”;
  - revisión: chip violeta `14A` y línea de conexión con su base.
- Numeración de líneas opcional, apagada por defecto.
- Regla de 60 caracteres y guía de margen; “zoom” 90-140 % sin reflow del texto.
- Barra de selección flotante: negrita, cursiva, subrayado, color, copiar personaje, buscar.
- Autocompletado de personajes al escribir `*`: lista de personajes existentes; `Tab` inserta `*PERSONAJE*` + TAB.
- Al pegar texto de Word, se ofrece “Limpiar formato” o “Conservar formato”; por defecto se limpia y se avisa.
- El cursor se mantiene visible al cambiar de take o al hacer seek; no se roba el foco al reproducir.

#### 12.5.3 Panel de vídeo y waveform

- Vídeo con relación de aspecto correcta, sin deformación; fondo negro; overlay de TC y nombre de take activo.
- Controles: play/pausa, ±5 s, ±5 min, velocidad (0.25×-4×), volumen, mute, selección de canal, loop, frame step, pantalla completa, ventana extra.
- Waveform: dos niveles (overview de toda la película y detalle con zoom), peaks calculados en Rust, render en canvas/WebGL.
- Marcadores de take sobre la waveform: color del personaje, forma distinta para revisión, tooltip con número/TC/personajes.
- Playhead sincronizado con el TC; clic en waveform mueve vídeo y cursor del guion; arrastrar selecciona región de loop.
- Región de loop visible con asas; `7`/`9` marcan inicio/fin, `8` sale; duración y TC in/out en el tooltip.
- La waveform se puede ocultar para ganar espacio; el vídeo se puede desacoplar a ventana secundaria.
- Si el códec no es compatible con el motor web, se usa el sidecar FFmpeg/libmpv y se muestra un aviso claro, no una pantalla negra.

#### 12.5.4 Modos de trabajo

| Modo | Activación | Comportamiento |
|---|---|---|
| **Pautado** | `P` o botón | `0` inserta take y TC; F2 cicla SOLO TC/REPLACE TC/OFF; foco en guion. |
| **Ajuste** | `A` o plugin | Loop, waveform grande, texto original/traducido, `7/8/9`; foco en reproducción. |
| **Lectura** | `L` | Sin edición; tipografía de atril; navegación por takes. |
| **Gráfico** | `Cmd/Ctrl+2` | Matriz; el vídeo se pausa si estaba reproduciendo, salvo preferencia. |

- El modo activo se muestra en la barra de estado, no en un modal.
- Cambiar de modo no modifica el documento ni la posición del vídeo.

#### 12.5.5 Inspector del take

- **Identidad:** número, revisión, TC, frames, rollo, estado.
- **Personajes:** chips con color, número de intervenciones, botón “aislar personaje”.
- **Texto:** número de líneas, caracteres, palabras, marcas detectadas.
- **Revisiones:** cadena `14 → 14A → 14B`, estado de cada una, botón “comparar”.
- **Notas:** texto libre por take; se exporta al Excel/PDF si se marca.
- **Acciones:** crear revisión, ir a TC, marcar grabado, copiar como texto, eliminar take (con confirmación).

#### 12.5.6 Perfil Classic MR2

Especificación normativa del modo `Clásica` (⌘⇧M). Debe reproducir la ergonomía de MR2 Dubbing v3.3 documentada en 4.9, sin mezclar el rail moderno ni la barra de estado Studio (que quedan para `Estudio`).

**Distribución:**

```text
┌───────────────────────────────────────────────┬──────────────────────────────┐
│ Barra negra: GUARDADO/SINCRO · TC HH:MM:SS    │                              │
│              fps · TAKE n · Rest. n · PLAY    │  Guion Arial 16 / 1.7        │
├───────────────────────────────────────────────┤  blanco, negro, sin colores  │
│ Vídeo (flex-1, object-contain)                │  por personaje               │
│  · SMPTE / MediaTime en amarillo              │  TAKE/TC en negrita          │
│  · vúmetro segmentado + cursor blanco         │  *PERSONAJE* peso normal     │
├───────────────────────────────────────────────┤                              │
│ Consola física MR2 (~29 % alto, gris cálido)  │                              │
│  teclas 7-9 / 4-6 / 1-3 / 0 / .               │                              │
│  Comandos · Opciones · Syncro / TC            │                              │
│  displays verdes · Propio/VIDEO · Audio1/2    │                              │
│  CENTRO: logo PAU·TA                          │                              │
│  DERECHA: CONTAR/INSERTA/CREAR/VER/AÑADIR     │                              │
└───────────────────────────────────────────────┴──────────────────────────────┘
```

- Reparto horizontal **69/31** (guion ~31,5 %) y vertical **71/29** (consola ~29 %). El divisor vertical es arrastrable; el horizontal vídeo↔waveform aparece cuando la onda está visible.
- Sin sidebar ni StatusBar moderna. TitleBar compacta y menú superior visibles.
- **Estado:** `NO GUARDADO` rojo; `SINCRO OK` verde; `TC n` ámbar; `Rest. n` amarillo; `▶ PLAY` fijo con vúmetro.
- **Consola:** mapeo exacto de 4.9.3. `0` muestra `SOLO TC` / `REPLACE TC` / `PEGAR TAKE`; `INSERTA TAKE` siempre corta take; `.` respeta `(SS)`/`(MM:SS)`; `AÑADIR minuto` alterna ese formato.
- **Guion:** `mr2-script-font` (Arial), 16 px/1.7, nombres normales, TAKE/TC bold, separadores de guiones, scrollbar clásica.
- **El Gráfico Classic:** vista propia (`ClassicGraphView.tsx`) con barra verde, `Gestionar Gráficos | Imprimir | Bases de Datos`, pestañas `Personajes | Pág1…`, tabla `Personaje | Total | Actor | BD | Color | Forzar | Pos.`, banner `COLOR SELECCIONADO` de 24 colores, matriz de bloques por color y recuentos copiables.
- **Accesibilidad:** el divisor horizontal vídeo/waveform se ajusta con arrastre, doble clic (54 px) y flechas ↑/↓; el vertical con arrastre y flechas ←/→.

### 12.6 Vista El Gráfico

**Objetivo:** leer de un vistazo quién interviene en cada take y cuánto trabajo tiene cada personaje, sin perder la densidad del gráfico clásico.

**Barra de herramientas:**

- Selector de proyecto y de rollo.
- Orden `TotTk` ↓ / `Personaje` A-Z / `Pos` (vertical) / `Actor`.
- Selector de color y botón “Aplicar a seleccionados”.
- Leyenda de marcas `X`, `ST`, `VO`, `R`, `S`, `O`.
- Control de página (`Pag 1 / 7`) y tamaño de página (49 por defecto).
- Buscar personaje; filtro “solo con takes”, “sin actor”, “con revisión”.
- Botones: `Actualizar todos`, `Guardar gráfico`, `Exportar`, `Imprimir`, `Cast`.

**Matriz:**

- Columna izquierda fija: personaje, total, actor, color, posición.
- Cabecera superior fija: número de take, TC abreviado, marca de revisión.
- Celdas de 24-28 px; `X` centrada; marcas ST/VO/R/S/O como badge con color y letra.
- Totales por fila y por columna; fila de totales al pie.
- Virtualización horizontal y vertical para 5 000 takes; solo se renderiza lo visible.
- Zoom 80-150 %; en zoom bajo, las celdas muestran solo color, con tooltip.
- Navegación con flechas; `Enter` abre el take en el editor; `Espacio` alterna marca; `0` limpia la marca.
- Selección rectangular con `Shift` para aplicar color/marca en bloque.
- Las revisiones se agrupan bajo la columna base con un chip `+1`; al expandir, aparecen `14A`, `14B` como subcolumnas. En política `all` se muestran siempre separadas.
- El encabezado de take muestra un punto violeta si tiene revisión y el TC de la última.
- “Totales solo la primera vez” se conserva como opción de impresión, no de pantalla.

**Panel lateral:**

- **Personajes:** lista reordenable (solo para gráfico vertical), color, actor asignado, total, botón `BD`.
- **Cast:** vista previa del listado personaje-actor; exportar/imprimir.
- **Reparto automático:** abre el asistente de documentales con grafo y explicación; nunca aplica sin confirmar.

**Estados vacíos:**

- Sin takes: “Aún no hay takes. Pulsa 0 en el editor o carga un guion.”
- Sin actores: “Carga Actores.txt o asigna actores desde el Inspector.”
- Sin gráfico guardado: “Crea el gráfico para ver la matriz.”

**Perfil Classic (12.5.6):** cuando `layout === "clasica"`, `GraphView` delega en `ClassicGraphView.tsx`, que reproduce la ventana real de 4.9.5: barra verde, `Gestionar Gráficos | Imprimir | Bases de Datos`, pestañas `Personajes / Pág1…`, tabla con `BD/Color/Forzar/Pos.`, banner `COLOR SELECCIONADO` de 24 colores, matriz de bloques por color y recuentos `Por colores / Por personaje / Por actor` copiables. El perfil Studio conserva la matriz moderna, filtros, inspector y exportación CSV.

### 12.7 Vista Estadillo

- Cabecera con KPIs: takes totales, efectivos, pendientes, personajes, actores, revisiones, tiempo estimado normal y banda aparte.
- Pestañas (una por sección del capítulo 4.7): `Colores`, `Personaje × color`, `Personaje × actor`, `Actor`, `Rollos`, `Estadillo`, `Bobinas`, `Tiempo`, `Líneas`, `Detalle`.
- Tablas con encabezado fijo, orden por columna, filtros y búsqueda; exportación directa a XLSX/CSV/PDF.
- La sección `Tiempo` muestra las dos estimaciones separadas y una nota de supuestos; no suma escenarios.
- Botón “Comparar con convocatorias” resalta personajes ya cubiertos y pendientes.
- Impresión: previsualización paginada, sin colores de interfaz, con logo opcional.

### 12.8 Vista Convocatorias

**Distribución:**

```text
┌───────────────────────────────┬──────────────────────────────────────────────┐
│ Calendario / días             │ Convocatoria seleccionada                    │
│ 06 ago · Mañana · Sala 1      │ Fecha · Turno · Sala · Técnico               │
│ 06 ago · Tarde · Sala 2       │ ┌──────────────────────────────────────────┐ │
│ 07 ago · Mañana · Sala 1      │ │ Actor        Takes  Hora   Fin   Estado  │ │
│                               │ │ Juan Pérez    76    08:30  12:00  ✓      │ │
│ [Nueva convocatoria]          │ │ Ana Lindo     33    12:00  13:30  ✓      │ │
│                               │ └──────────────────────────────────────────┘ │
│ Takes restantes: 481 (rojo)   │ Uso de sala ███████░░░ 68 %                  │
│                               │ [Generar RTF] [Guardar RTF] [Ver DubCard]    │
└───────────────────────────────┴──────────────────────────────────────────────┘
```

- **Calendario/board:** agrupación por fecha, turno y sala; arrastrar una convocatoria a otro día pide confirmación y revalida conflictos.
- **Pool de actores:** búsqueda, filtro por personaje, takes disponibles, estado (`libre`, `asignado`, `conflicto`), arrastrar a la convocatoria.
- **Asignación:** al soltar, diálogo inline con takes (total o parcial) y hora de inicio; valida que el actor no esté en otra convocatoria activa.
- **Conflicto:** fila roja, icono de alerta, texto “Ana ya está en 06/08 Tarde · Sala 2”; acciones “Mover”, “Liberar”, “Cancelar”.
- **Cálculos:** takes restantes en rojo, hora de fin, barra de uso de sala; recalculan al cambiar takes/hora/takes por hora.
- **RTF:** previsualización en panel derecho con las opciones `Separador -`, `Agrupar actores`, `Agregar tabla`; el archivo se guarda en la jerarquía del capítulo 5.5.
- **DubCard:** botón que abre la vista 12.9 con los datos de la convocatoria.
- **Multi-día:** copiar convocatoria, duplicar semana, plantillas; siempre con vista previa y sin duplicar takes.

### 12.9 Vista DubCard

- Lienzo de ficha en proporción 16:9 o vertical, fondo oscuro por defecto y opción claro.
- Vista previa en vivo (WYSIWYG) con zoom; el texto se edita en el Inspector, no sobre el lienzo.
- Campos: título, subtítulo, estudio, director, traductor, mezclador, ayudante, fecha, logo.
- Selector de actores 4-10; orden automático por takes descendente; reordenación manual solo dentro de la selección y con aviso de que no altera el cómputo.
- Logo: `Logo.jpg` 560×160 por defecto; permite arrastrar PNG/SVG con validación de tamaño y fondo.
- Exportar: BMP legacy, PNG, PDF; nombres `<proyecto> - DUBCARD.bmp`, `.png`, `.pdf`.
- Validaciones: menos de 4 actores bloquea la exportación con mensaje claro; más de 10 requiere recorte explícito.
- Modo presentación para mostrar la ficha en pantalla completa.

### 12.10 Vista Ajustes

Categorías en una navegación secundaria dentro de la vista:

| Categoría | Contenido |
|---|---|
| **General** | Idioma, proyecto por defecto, rutas, asociación de archivos, inicio. |
| **Editor** | Fuente, tamaño, ancho de línea, numeración, autocompletado, formato al pegar. |
| **Reproducción** | Motor de vídeo, fps, drop-frame, saltos, volumen, canal, loop, caché. |
| **El Gráfico / Estadillo** | Líneas por página, colores, orden, política de revisiones, totales repetidos. |
| **Convocatorias** | Takes/hora, banda aparte, hora de inicio, redondeo, carpeta de salida. |
| **DubCard** | Número de actores, logo, plantilla, colores. |
| **Legacy** | Los 59 slots de `settings`, bancos `1`/`2`, macros, `Actores.txt`; modo avanzado. |
| **Atajos** | Editor de keymap por contexto, perfil Classic/Studio, importar/exportar JSON. |
| **Apariencia** | Tema, densidad, contraste, movimiento reducido, tamaño de UI. |
| **Backups** | Intervalo, carpeta, retención, recuperación, snapshots. |
| **Avanzado** | Compatibilidad, logs, diagnóstico, reset de caché, privacidad. |

- Los cambios se aplican al instante salvo los que requieren reinicio (motor de vídeo); en ese caso se muestra un aviso persistente.
- `Guardar configuración` es explícito para los ajustes legacy; el resto se autoguarda con debounce.
- Los campos desconocidos de `settings` se muestran en `Legacy → Avanzado` con su valor crudo y una advertencia.
- Importar/exportar configuración en JSON versionado; nunca se exportan rutas absolutas ni datos personales por defecto.
- “Restablecer valores de fábrica” pide confirmación y ofrece backup.

### 12.11 Paleta de comandos (`Cmd+K` / `Ctrl+K`)

**Apertura:**

- macOS: `Cmd+K`.
- Windows/Linux: `Ctrl+K` en perfil **Studio** (defecto en instalaciones nuevas).
- Perfil **Classic**: `Ctrl+K` conserva “Eliminar formato” (legado de 2.9) y la paleta se abre con `Ctrl+Shift+K`. En macOS, `Cmd+K` abre siempre la paleta porque MR2 no tenía equivalente macOS.
- También se abre desde el botón de búsqueda de la barra superior y desde `?` → “Buscar comando”.

**Comportamiento:**

- Overlay centrado de 640 px, altura máxima 70vh, fondo `surface-2`, borde `border`, sombra `shadow-3`.
- Campo de búsqueda con icono, placeholder “Busca un comando, take, personaje o ajuste…”, y `Esc` para cerrar.
- Resultados agrupados: `Recientes`, `Acciones`, `Ir a`, `Takes`, `Personajes`, `Ajustes`, `Ayuda`.
- Búsqueda difusa tolerante a acentos y mayúsculas; resaltado del match; descripción y atajo a la derecha.
- `↑/↓` navega, `Enter` ejecuta, `Tab` completa prefijo, `Cmd/Ctrl+Enter` ejecuta sin cerrar (para acciones repetibles), `Esc` cierra.
- Cada resultado muestra el atajo efectivo del keymap activo; si hay conflicto, se marca.
- La paleta recuerda los últimos 8 comandos por proyecto y los 5 globales.
- No ejecuta acciones destructivas sin confirmación (borrar proyecto, eliminar take, aplicar reparto).
- Accesible: rol `dialog`, `aria-modal`, foco atrapado, `aria-activedescendant`, anuncio del número de resultados.

**Prefijos de búsqueda:**

| Prefijo | Ejemplo | Resultado |
|---|---|---|
| `>` | `> exportar pdf` | Solo comandos. |
| `@` | `@ MARTA` | Personajes. |
| `#` | `# 14A` | Takes por número/clave. |
| `:` | `: 01:12:30` | Ir a TC (acepta frames). |
| `~` | `~ tema` | Ajustes. |
| `?` | `? atajo` | Ayuda y atajos. |

**Comandos mínimos:**

| Comando | ID | Atajo Studio |
|---|---|---|
| Nuevo proyecto | `project.new` | `Cmd/Ctrl+N` |
| Abrir proyecto | `project.open` | `Cmd/Ctrl+O` |
| Guardar | `project.save` | `Cmd/Ctrl+S` |
| Guardar como | `project.saveAs` | `Cmd/Ctrl+Shift+S` |
| Importar SRT/DOCX | `project.import` | — |
| Exportar PDF de atril | `export.pdf` | — |
| Exportar Excel | `export.xlsx` | — |
| Exportar CSV | `export.csv` | — |
| Ir a Editor | `view.editor` | `Cmd/Ctrl+1` |
| Ir a El Gráfico | `view.graph` | `Cmd/Ctrl+2` |
| Ir a Estadillo | `view.estadillo` | `Cmd/Ctrl+3` |
| Ir a Convocatorias | `view.convocatorias` | `Cmd/Ctrl+4` |
| Ir a DubCard | `view.dubcard` | `Cmd/Ctrl+5` |
| Ir a Ajustes | `view.settings` | `Cmd/Ctrl+6` (alias `Cmd/Ctrl+,`) |
| Insertar take | `take.insert` | `0` (numpad) |
| Ciclar SOLO TC / REPLACE / OFF | `take.mode.cycle` | `F2` |
| Crear revisión | `take.revision.create` | `Cmd/Ctrl+Shift+R` |
| Contar takes | `take.renumber` | — |
| Ir a TC | `timecode.goto` | `F11` |
| Sincronizar TC con imagen | `timecode.sync` | — |
| Aplicar offset | `timecode.offset` | — |
| Reparar asteriscos | `text.repairAsterisks` | `F9` |
| Forzar restaurar texto | `text.forceRestore` | — |
| Pautado adaptativo | `text.autopautado` | — |
| Re-pautado desde aquí | `text.repautado` | `Ctrl+F` |
| Buscar/reemplazar | `search.replace` | `Ctrl+B` |
| Búsqueda global (paleta) | `search.instant` | `Cmd/Ctrl+K` |
| Buscar en documento | `search.document` | `Cmd/Ctrl+Shift+F` |
| Reproducir/pausar | `media.playPause` | `2` |
| Loop in/out | `media.loop` | `7` / `9` |
| Cambiar tema | `appearance.theme` | — |
| Atajos de teclado | `help.shortcuts` | `?` |

### 12.12 Contador de takes y líneas en tiempo real

**Requisito:** el usuario debe saber en todo momento cuánto guion tiene y cuánto le falta, sin ejecutar “Contar Takes” ni abrir el Estadillo.

**Ubicación:**

- Barra de estado global (siempre visible).
- Cabecera de la vista Editor (resumen del documento).
- Rail de takes (contador filtrado).
- Inspector (métricas de la selección).

**Métricas:**

| Métrica | Definición | Ejemplo |
|---|---|---|
| `Takes` | Número de cabeceras `TAKE #n` del documento. | `212` |
| `Efectivos` | Takes que cuentan según la política de revisión (`latest` por defecto). | `204` |
| `Revisiones` | Cabeceras con sufijo (`14A`, `14B`). | `8` |
| `Sin TC` | Takes sin TC válido o con TC `00:00:00:00`/vacío. | `3` |
| `Líneas` | Líneas no vacías del documento. | `3.481` |
| `Diálogo` | Líneas con personaje + texto. | `2.902` |
| `Intervenciones` | Apariciones de `*PERSONAJE*` (incluye repetidas en un take). | `3.140` |
| `Personajes` | Personajes distintos (normalizados para conteo). | `12` |
| `Palabras` | Tokens de texto de diálogo, sin marcas ni TC. | `18.420` |
| `Caracteres` | Caracteres de diálogo, sin TAB ni marcas. | `102.338` |
| `Selección` | Líneas/caracteres seleccionados. | `3 líneas · 142 car.` |

**Formato de la barra de estado:**

```text
Takes 212 · 204 efectivos · 8 rev. · Líneas 3.481 · Diálogo 2.902 · 12 personajes
```

- Si hay takes sin TC, se añade un chip ámbar `3 sin TC` clicable que filtra el rail.
- Si hay conflictos de revisión, chip violeta `8 rev.` clicable.
- Si hay una selección, se sustituye el bloque de palabras por `Sel. 3 líneas · 142 car.`.
- Los números usan separador de miles local (`3.481` en español) y `tabular-nums`.
- Cero se muestra como `0`, nunca como `—`, salvo métricas no aplicables.

**Cálculo y rendimiento:**

1. El parser incremental mantiene un índice de líneas y cabeceras; no se reparsea todo el documento en cada tecla.
2. El contador se recalcula con debounce de 50 ms y se publica en un store de solo lectura.
3. El render del contador no puede superar 1 ms; el commit completo, 16 ms.
4. En documentos de 20 000 líneas, el primer cálculo es < 100 ms y los incrementales < 8 ms.
5. Los totales del contador deben coincidir **exactamente** con los del Estadillo/Exportación para la misma política.
6. `aria-live="polite"` anuncia solo cambios agregados (p. ej. al guardar), no cada pulsación, para no saturar al lector de pantalla.

**Ejemplo:**

```text
Takes 212 · 204 efectivos · 8 rev. · Líneas 3.481 · 12 personajes · 3 sin TC
```

### 12.13 Patrones de interacción y atajos

- **Guardado:** `Cmd/Ctrl+S`; autoguardado opcional cada N segundos con indicador; backups legacy cada 300 s.
- **Deshacer/rehacer:** `Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`; historial por documento, agrupado por operación (no por pulsación).
- **Portapapeles:** copiar/cortar/pegar nativos; al pegar texto con formato se ofrece limpiar.
- **Arrastrar y soltar:** vídeo → panel de vídeo; `.srt`/`.docx`/`.txt`/`.rtf` → editor (abre importador); `Actores.txt` → base de actores; imagen → logo de DubCard.
- **Notificaciones:** toast abajo a la derecha, 4 s, con acción “Deshacer” cuando aplica; los errores persisten hasta cerrarse.
- **Progreso:** operaciones > 300 ms muestran barra determinada o indeterminada con cancelación; nunca congelan la UI.
- **Confirmaciones:** solo para pérdida de datos, sobrescritura, borrado y cambios que afectan a convocatorias confirmadas.
- **Foco:** al abrir un panel/diálogo, el foco va al primer campo útil; al cerrar, vuelve al elemento de origen.
- **Atajos de una tecla:** `0`-`9`, `.`, `F1`-`F12` solo cuando el foco está en el editor o el reproductor, nunca en un campo de texto.
- **macOS:** `Cmd` para acciones de aplicación; `Ctrl` se acepta como alias en el perfil Classic. Mostrar siempre el modificador correcto en menús y paleta.
- **Windows/Linux:** `Ctrl`; `Alt` para menús; `F10` para foco en menú.
- **Conflictos:** el editor de atajos detecta duplicados y ofrece reasignar; los atajos del sistema no se pueden sobrescribir.
- **Perfil Classic vs. Studio:** el perfil Classic conserva los atajos de aplicación de MR2 (`Ctrl+N/A/G/P/U/Q`, `Ctrl+K` = Eliminar formato, `Ctrl+F` = Re-pautado) y la botonera numérica; el perfil Studio usa convenciones de plataforma en las acciones de aplicación (`Cmd/Ctrl+N/O/S`, `Cmd/Ctrl+K` = paleta, `Cmd/Ctrl+Shift+F` = buscar), pero mantiene `Ctrl+F` como Re-pautado para no romper el flujo de trabajo. Un proyecto legacy abre en Classic por defecto; el usuario puede cambiar de perfil sin perder sus keymaps. Las acciones de edición de texto y los atajos de una tecla (`0`, `F2`, `F11`…) son idénticos en ambos perfiles.

### 12.14 Accesibilidad, multi-ventana y rendimiento

**Accesibilidad (WCAG 2.2 AA):**

- Navegación completa por teclado; sin trampas de foco.
- Anillo de foco de 2 px `--pt-focus`, visible en ambos temas.
- Contraste mínimo 4.5:1; los estados no se comunican solo por color (icono + texto).
- Objetivos táctiles ≥ 24×24 px; en densidad Presentación, ≥ 32×32 px.
- `prefers-reduced-motion`, `prefers-contrast` y zoom del sistema respetados.
- Etiquetas ARIA en iconos, celdas del gráfico, waveform y contadores.
- La paleta de comandos y los diálogos atrapan el foco y lo restauran.
- El texto del guion se puede ampliar sin romper el ancho de 60 caracteres (zoom con scroll horizontal).

**Multi-ventana:**

- Ventana de vídeo independiente (`Cmd/Ctrl+Shift+V`), siempre encima opcional.
- Ventana de El Gráfico para segundo monitor.
- Ventana flotante de Ajuste/RTF, siempre encima y redimensionable (equivalente al plugin clásico).
- Sincronización de estado por eventos Tauri; cerrar una ventana no pierde el documento.
- Recordar posición/tamaño por monitor; si el monitor desaparece, recolocar en el principal.

**Rendimiento:**

- Arranque en frío < 2 s en SSD; apertura de proyecto de 5 000 takes < 1 s.
- Scroll del guion a 60 fps; matriz de 5 000 × 50 virtualizada a 60 fps.
- Waveform de 2 h renderizada en < 1 s desde caché; cálculo inicial en segundo plano.
- Búsqueda < 50 ms en 20 000 líneas; paleta < 50 ms.
- Sin bloqueos del hilo de UI por IO, parseo, PDF o Excel.

### 12.15 Arquitectura del frontend

```text
ui/
├── index.html
├── public/
│   ├── fonts/                  # Courier Prime, JetBrains Mono, Inter (woff2)
│   ├── icons/
│   ├── PAUOTA_logo.svg
│   └── PAUOTA_splash.png
├── src/
│   ├── main.tsx
│   ├── app/
│   │   ├── App.tsx
│   │   ├── Shell.tsx           # barra de título, nav, status bar
│   │   ├── routes.tsx
│   │   └── providers.tsx
│   ├── features/
│   │   ├── editor/             # guion, rail, inspector, modos
│   │   ├── media/              # vídeo, waveform, transporte
│   │   ├── graph/              # matriz, colores, cast
│   │   ├── estadillo/
│   │   ├── convocatorias/
│   │   ├── dubcard/
│   │   ├── settings/
│   │   ├── palette/
│   │   └── importers/
│   ├── components/
│   │   ├── ui/                 # Button, Dialog, Tabs, Table, Toast…
│   │   ├── forms/
│   │   └── layout/
│   ├── lib/
│   │   ├── ipc.ts              # envoltorio tipado de invoke
│   │   ├── query.ts            # TanStack Query
│   │   ├── keymap.ts
│   │   ├── format.ts           # TC, números, fechas
│   │   ├── theme.ts
│   │   └── a11y.ts
│   ├── stores/
│   │   ├── project.ts
│   │   ├── editor.ts
│   │   ├── media.ts
│   │   └── ui.ts
│   ├── styles/
│   │   ├── tokens.css
│   │   ├── themes.css
│   │   ├── typography.css
│   │   └── globals.css
│   └── workers/
│       ├── parser.worker.ts
│       └── waveform.worker.ts
├── tailwind.config.ts
├── vite.config.ts
└── package.json
```

**Decisiones:**

- **React 18+ + TypeScript estricto** (`strict`, `noUncheckedIndexedAccess`), Vite.
- **Tailwind CSS** con tokens en CSS variables; no valores hex sueltos en componentes.
- **Radix UI** para primitivas accesibles (dialog, popover, tabs, tooltip, menu); **cmdk** para la paleta; **TanStack Virtual/Table** para listas y matriz; **CodeMirror 6** para el guion.
- **Zustand** para estado de UI y selección; **TanStack Query** para operaciones IPC asíncronas. El estado de dominio autoritativo vive en Rust; el frontend mantiene una copia optimista con rollback.
- **Zod** para validar payloads IPC y formularios; **react-hook-form** para formularios complejos.
- **i18n** con `es` por defecto y estructura para `en`; los términos legacy no se traducen en el perfil Classic.
- **Testing:** Vitest + Testing Library para componentes; Playwright para flujos; `axe-core` en CI; snapshots visuales de temas.
- **Sin `any`**, sin lógica de dominio duplicada en TS; los cálculos de TC y conteo se delegan a Rust.

### 12.16 Criterios de aceptación de la interfaz

- [ ] La barra lateral muestra exactamente Editor/Vídeo, El Gráfico, Estadillo, Convocatorias, DubCard y Ajustes, con atajos `Cmd/Ctrl+1…6`.
- [ ] Cambiar de vista conserva scroll, filtro y selección de cada una.
- [ ] El tema oscuro y el claro se alternan sin flash y sin perder contraste AA.
- [ ] El editor usa `Courier Prime` a 60 caracteres y el gráfico `JetBrains Mono`.
- [ ] `Cmd+K` (macOS) y `Ctrl+K` (Windows, perfil Studio) abren la paleta; en perfil Classic se conserva “Eliminar formato”.
- [ ] La paleta encuentra comandos, personajes, takes y TC con prefijos y ejecuta con teclado.
- [ ] El contador muestra takes, efectivos, revisiones, líneas, diálogo y personajes, y coincide con el Estadillo.
- [ ] Crear `14A` se refleja en el rail, el gráfico, el estadillo y el contador sin duplicar.
- [ ] El vídeo y la waveform se sincronizan; clic en waveform mueve el cursor del guion.
- [ ] Todas las acciones tienen foco visible y se pueden ejecutar sin ratón.
- [ ] Con 5 000 takes y 2 h de vídeo, la UI mantiene 60 fps en scroll y no bloquea al exportar.

---

## 13. Plan de implementación por fases y empaquetado

### 13.1 Estrategia

- **Vertical slices:** cada fase entrega una porción usable de punta a punta (Rust → IPC → UI → export), no capas aisladas.
- **Compatibilidad como puerta:** ninguna fase se cierra si rompe un golden file legacy o un atajo clásico.
- **Calidad continua:** `cargo check --workspace` y `cargo test --workspace` en cada PR; `pnpm typecheck`, `pnpm test` y `pnpm lint` en UI; E2E en nightly.
- **Rama principal estable:** `main` siempre compila y genera instaladores; las fases viven en ramas cortas.
- **Datos reales:** cada fase de producción se valida con un proyecto real anonimizado (texto, vídeo, convocatorias).
- **Build nativo:** macOS se compila y firma en macOS; Windows se compila y firma en Windows. No se promete cross-compilación de instaladores; el CI usa runners nativos.

### 13.2 Fases

| Fase | Duración indicativa | Entregable | Criterio de salida |
|---|---:|---|---|
| **F0 — Fundación** | 1 semana | Workspace, CI, shell Tauri, tokens, contratos IPC, assets. | `cargo check/test` verdes; app abre en macOS y Windows; tema oscuro/claro conmutable. |
| **F1 — Núcleo legacy** | 2-3 semanas | `timecode`, `parser`, `settings`, bancos, `Actores.txt`, encoding. | Golden files 100 %; round-trip; tests de TC y offset. |
| **F2 — Editor y takes** | 3 semanas | Editor CodeMirror, rail, inserción `0`, F2, F3, F7-F12, undo, backups, contadores. | Flujo manual completo; contadores exactos; atajos clásicos. |
| **F3 — Pautado** | 2 semanas | Adaptativo, por personaje, re-pautado, reparación, subtítulos. | Paridad con el manual en 3 guiones reales. |
| **F4 — Vídeo y waveform** | 2-3 semanas | Reproductor, sidecar FFmpeg, peaks, sync, loop, ventana extra. | Seek < 150 ms; desviación < 1 frame/h; atajos intactos. |
| **F5 — Gráfico y Estadillo** | 3 semanas | Matriz, marcas, colores, páginas, estadillo 10 secciones, reparto. | Totales validados; export XLSX/CSV; 5 000 takes fluidos. |
| **F6 — Convocatorias y DubCard** | 2-3 semanas | Agenda, conflictos, RTF, DubCard BMP/PNG/PDF. | RTF/BMP validados contra MR2; conflictos correctos. |
| **F7 — Exportadores** | 2 semanas | PDF de atril, XLSX, CSV, SRT, RTF, XLM legacy, MIDI Lhex, CSV TESI. | PDF determinista; Excel sin reparaciones; nombres legacy. |
| **F8 — v2 Studio** | 3 semanas | Revisión `14A`, importadores SRT/DOCX, paleta, keymaps, temas, búsqueda. | Criterios 9.8-9.10 y 12.16; sin regresiones. |
| **F9 — Endurecimiento y release** | 2-3 semanas | Rendimiento, accesibilidad, firmas, notarización, instaladores, updater. | QA matrix; `.dmg` y `.msi`/`.exe` firmados; checklist E. |

**Total indicativo:** 20-24 semanas con un equipo de 2-3 personas (1 Rust, 1 frontend, 1 QA/producto a tiempo parcial). Las fases pueden solaparse en F4/F5 y F7/F8.

#### F0 — Fundación

- Crear workspace `crates/core` + `src-tauri` + `ui`; `Cargo.toml` con `resolver = "2"`, edition 2021, `rust-version = "1.77"`.
- Configurar `src-tauri/tauri.conf.json` (ventana 1440×900, mínimo 1024×640, identifier `com.pauta.studio`).
- Copiar iconos y assets de `PAUTA Studio Assets/` a `src-tauri/icons/` y `ui/public/`.
- Definir tokens de 12.3, fuentes locales, shell con barra lateral y tema.
- Crear `ipc.ts` tipado y los comandos “hello”/`project.info` como contrato.
- CI: matriz macOS/Windows, caché de Cargo y pnpm, artefactos de desarrollo.
- **Salida:** app vacía navegable, sin lógica de dominio en TS, con tests y lint.

#### F1 — Núcleo legacy

- `timecode.rs`: fps racionales, drop-frame, parse/format, offset, rangos, rollover; tests exhaustivos.
- `parser.rs`: gramática 2.2, cabeceras, personajes, TC, marcas, subtítulos, `CA-SE`, rollos, tolerancia y round-trip.
- `settings.rs`: 59 slots, multilínea 34, estilos de comillas/booleanos, `extra`.
- `legacy_files.rs`: bancos 1/2 (44), macros (4 pares), `Actores.txt`, `cnv` (import).
- `encoding.rs`: CP1252/UTF-8/BOM, CRLF/LF.
- **Salida:** golden files de `_referencia_original/` pasan; ningún archivo se reescribe sin cambios.

#### F2 — Editor y takes

- CodeMirror 6 con modo MR2 y decoraciones; sin pérdida de TAB/espacios.
- Rail de takes, inspector, barra de estado y contadores incrementales.
- Inserción de take `0`, F2, F3, F7, F8, F4, F9, F12, F1, F11.
- Backups cada 300 s, recuperación `Ctrl+R`, snapshots.
- Buscar/reemplazar clásico `Ctrl+B`; undo/redo agrupado.
- **Salida:** un guion real se puede pautar manualmente de principio a fin.

#### F3 — Pautado

- Adaptativo con los 6 parámetros, 3 presets, “Recupera texto original”.
- Pautado por personaje y re-pautado `Ctrl+F`.
- Forzar restaurar, eliminar líneas vacías, reparar asteriscos.
- Subtítulos F3, lista exacta de nombres, TC IN/OUT +2 s.
- **Salida:** comparación lado a lado con MR2 en 3 guiones (documental, serie, película).

#### F4 — Vídeo y waveform

- Integración FFmpeg sidecar (macOS/Windows) y fallback web.
- Extracción de audio, peaks multirresolución, caché `.peaks`.
- Sincronía TC, offset, frame step, loop 7/9/8, canales, volumen, velocidad.
- Ventana de vídeo extra y overlay.
- **Salida:** criterios 9.2.4; ningún atajo clásico secuestrado.

#### F5 — Gráfico y Estadillo

- Matriz virtualizada, marcas ST/VO/R/S/O, colores, páginas de 49, TotTk.
- Reparto automático de documentales (grafo + exclusión).
- Estadillo de 10 secciones, tiempo estimado, exportación XLSX/CSV.
- **Salida:** totales idénticos al cálculo de referencia; 5 000 takes sin lag.

#### F6 — Convocatorias y DubCard

- Modelo `cnv` migrado a SQLite; agenda por fecha/turno/sala.
- Asignación de actores, conflictos, takes restantes, hora de fin, barra de sala.
- RTF de convocatoria con opciones de separador/agrupación/tabla.
- DubCard 4-10 actores, logo 560×160, BMP/PNG/PDF.
- **Salida:** una convocatoria real generada y comparada con MR2.

#### F7 — Exportadores

- PDF de atril (A4/Letter, 1-2 columnas, fuentes embebidas).
- XLSX multi-hoja, CSV con BOM/separador, SRT, RTF, XLM legacy, MIDI Lhex, CSV TESI.
- Nombres legacy y carpetas configurables.
- **Salida:** exports abren en Excel/Word/PDF sin avisos; totales coinciden.

#### F8 — v2 Studio

- Revisiones `14A/14B` con políticas `latest/all/base` y recálculo.
- Importadores SRT/DOCX con previsualización e informe.
- Paleta `Cmd+K`/`Ctrl+K`, búsqueda FTS5, prefijos y comandos.
- Keymap Classic/Studio, editor de atajos, import/export JSON.
- Temas, densidades, accesibilidad y multi-ventana.
- **Salida:** criterios 9.8-9.10 y 12.16; checklist de regresión clásica.

#### F9 — Endurecimiento y release

- Perfilado de arranque, apertura, scroll, matriz, PDF y Excel.
- Fuzzing del parser y de importadores; límites de tamaño/zip bombs.
- Firma y notarización macOS; firma Windows; instaladores.
- QA matrix, manual de usuario, changelog, telemetría opt-in (off por defecto).
- **Salida:** release candidate firmado, instalable y actualizable.

### 13.3 Estructura final del workspace

```text
PAUTA/
├── Cargo.toml                     # workspace
├── Cargo.lock
├── README.md
├── SPEC.md
├── AGENTS.md
├── _referencia_original/
├── PAUTA Studio Assets/
├── crates/
│   └── core/
│       ├── Cargo.toml
│       └── src/
│           ├── lib.rs
│           ├── timecode.rs
│           ├── encoding.rs
│           ├── parser.rs
│           ├── tokenizer.rs
│           ├── rtf.rs
│           ├── settings.rs
│           ├── legacy_files.rs
│           ├── breakdown.rs
│           ├── production.rs
│           ├── graph.rs
│           ├── revision.rs
│           ├── convocatorias.rs
│           ├── dubcard.rs
│           ├── exporter/
│           │   ├── mod.rs
│           │   ├── pdf_atril.rs
│           │   ├── xlsx.rs
│           │   ├── csv.rs
│           │   ├── srt.rs
│           │   ├── rtf.rs
│           │   ├── xlm.rs
│           │   └── dubcard.rs
│           ├── importers/
│           │   ├── srt.rs
│           │   └── docx.rs
│           ├── search.rs
│           └── error.rs
├── src-tauri/
│   ├── Cargo.toml
│   ├── build.rs
│   ├── tauri.conf.json
│   ├── capabilities/
│   │   └── default.json
│   ├── icons/
│   │   ├── PAUOTA_AppIcon.icns
│   │   ├── PAUOTA_AppIcon.ico
│   │   ├── icon_16x16.png … icon_1024x1024.png
│   │   └── icon.icns / icon.ico
│   ├── binaries/                  # sidecar ffmpeg-<target-triple>
│   ├── resources/
│   └── src/
│       ├── main.rs
│       ├── lib.rs
│       ├── commands/
│       ├── state.rs
│       └── media.rs
├── ui/
│   ├── package.json
│   ├── vite.config.ts
│   ├── tailwind.config.ts
│   ├── index.html
│   ├── public/
│   └── src/                       # ver 12.15
├── scripts/
│   ├── build-macos.sh
│   ├── build-windows.ps1
│   ├── notarize.sh
│   └── verify-legacy.sh
├── packaging/
│   ├── macos/
│   │   ├── dmg-background.png
│   │   └── entitlements.plist
│   └── windows/
│       ├── installer-banner.bmp
│       └── installer-icon.ico
└── .github/workflows/
    ├── ci.yml
    └── release.yml
```

### 13.4 Empaquetado macOS (`.app` y `.dmg`)

**Requisitos:**

- macOS 11 Big Sur o superior (configurable; mínimo real probado 12).
- Xcode Command Line Tools; Rust targets `aarch64-apple-darwin` y `x86_64-apple-darwin`.
- Cuenta Apple Developer para firma y notarización.
- `ffmpeg` sidecar compilado para ambas arquitecturas (o universal con `lipo`).

**Comandos:**

```bash
rustup target add aarch64-apple-darwin x86_64-apple-darwin
pnpm --dir ui install
pnpm --dir ui build
cargo tauri build --target universal-apple-darwin --bundles app,dmg
```

**Configuración específica:**

```json
{
  "bundle": {
    "macOS": {
      "minimumSystemVersion": "11.0",
      "signingIdentity": "Developer ID Application: <Estudio> (<TEAM_ID>)",
      "hardenedRuntime": true,
      "entitlements": "packaging/macos/entitlements.plist",
      "dmg": {
        "background": "packaging/macos/dmg-background.png",
        "windowSize": { "width": 660, "height": 420 },
        "appPosition": { "x": 180, "y": 200 },
        "applicationFolderPosition": { "x": 480, "y": 200 }
      }
    }
  }
}
```

**Firma y notarización:**

```bash
codesign --deep --force --options runtime \
  --entitlements packaging/macos/entitlements.plist \
  --sign "Developer ID Application: <Estudio> (<TEAM_ID>)" \
  "PAU·TA.app/Contents/MacOS/pauta-app"

xcrun notarytool submit "PAU·TA_<version>_universal.dmg" \
  --apple-id "$APPLE_ID" --team-id "$APPLE_TEAM_ID" \
  --password "$APPLE_APP_PASSWORD" --wait
xcrun stapler staple "PAU·TA_<version>_universal.dmg"
```

- Firmar también el sidecar FFmpeg y cualquier `.dylib`; `--deep` no sustituye firmar binarios anidados.
- `entitlements.plist` mínimo: `com.apple.security.cs.allow-jit` solo si el motor web lo exige; acceso a archivos seleccionados por el usuario; sin sandbox de App Store (distribución directa).
- Verificar con `spctl --assess --type execute -vv` y `codesign --verify --deep --strict`.
- El DMG debe montar, mostrar el icono de la app a la izquierda y `Applications` a la derecha, con fondo oscuro PAU·TA y sin ventanas superpuestas.
- Nombre de artefacto: `PAU-TA_<version>_universal.dmg` (sin caracteres problemáticos para CI; el nombre comercial interior sigue siendo `PAU·TA`).

**Universal binary:**

- `lipo -info` debe listar `x86_64 arm64`.
- Probar en Apple Silicon y en Intel (o Rosetta) antes de publicar.
- La caché de waveform y los paths no deben asumir arquitectura.

### 13.5 Empaquetado Windows (`.msi` y `.exe`/NSIS)

**Requisitos:**

- Windows 10 1809+ / Windows 11, x64 (arm64 opcional).
- Rust target `x86_64-pc-windows-msvc`.
- Visual Studio Build Tools con C++ y Windows SDK.
- WiX Toolset 3 para `.msi`; NSIS para `.exe` (Tauri lo descarga/gestiona).
- Certificado de firma de código (EV o estándar) y timestamp.

**Comandos:**

```powershell
rustup target add x86_64-pc-windows-msvc
pnpm --dir ui install
pnpm --dir ui build
cargo tauri build --target x86_64-pc-windows-msvc --bundles msi,nsis
```

**Configuración:**

```json
{
  "bundle": {
    "windows": {
      "certificateThumbprint": "<THUMBPRINT>",
      "digestAlgorithm": "sha256",
      "timestampUrl": "http://timestamp.digicert.com",
      "nsis": {
        "installMode": "perMachine",
        "languages": ["Spanish", "English"],
        "displayLanguageSelector": true,
        "installerIcon": "icons/PAUOTA_AppIcon.ico"
      },
      "wix": {
        "language": ["es-ES", "en-US"]
      }
    }
  }
}
```

- `perMachine` instala en `C:\Program Files\PAU·TA` y exige UAC; ofrecer `perUser` si el estudio no tiene permisos.
- Asociaciones de archivo: `.mr2x` (proyecto PAU·TA) y `.mr2` (legacy, solo lectura/importación). Registrar icono y descripción; no secuestrar la asociación si el usuario la tenía en MR2 sin preguntar.
- Acceso directo en Menú Inicio y Escritorio (opcional).
- El instalador debe detectar una versión anterior y actualizar conservando preferencias; no borrar proyectos.
- Firmar `.exe`, `.msi` y el instalador NSIS con `signtool`; verificar con `signtool verify /pa /v`.
- SmartScreen: la reputación requiere firma EV y tiempo; documentar el aviso en la primera instalación.
- Nombre de artefacto: `PAU-TA_<version>_x64-setup.exe` y `PAU-TA_<version>_x64_en-US.msi`.

### 13.6 `tauri.conf.json` de referencia

```json
{
  "$schema": "https://schema.tauri.app/config/2",
  "productName": "PAU·TA",
  "version": "1.0.0",
  "identifier": "com.pauta.studio",
  "build": {
    "beforeDevCommand": "pnpm --dir ui dev",
    "devUrl": "http://localhost:1420",
    "beforeBuildCommand": "pnpm --dir ui build",
    "frontendDist": "../ui/dist"
  },
  "app": {
    "windows": [
      {
        "label": "main",
        "title": "PAU·TA",
        "width": 1440,
        "height": 900,
        "minWidth": 1024,
        "minHeight": 640,
        "resizable": true,
        "fullscreen": false,
        "titleBarStyle": "Overlay",
        "hiddenTitle": true
      }
    ],
    "security": {
      "csp": "default-src 'self'; img-src 'self' asset: https://asset.localhost data:; media-src 'self' asset: https://asset.localhost blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self' ipc: http://ipc.localhost"
    }
  },
  "bundle": {
    "active": true,
    "targets": "all",
    "icon": [
      "icons/PAUOTA_AppIcon.icns",
      "icons/PAUOTA_AppIcon.ico",
      "icons/icon_32x32.png",
      "icons/icon_128x128.png",
      "icons/icon_256x256.png",
      "icons/icon_512x512.png",
      "icons/icon_1024x1024.png"
    ],
    "resources": ["resources/*"],
    "externalBin": ["binaries/ffmpeg"],
    "fileAssociations": [
      {
        "ext": ["mr2x"],
        "name": "Proyecto PAU·TA",
        "description": "Proyecto de pautado y doblaje PAU·TA",
        "role": "Editor",
        "mimeType": "application/x-pauta-project"
      },
      {
        "ext": ["mr2"],
        "name": "Proyecto MR2 (legacy)",
        "description": "Proyecto MR2-Dubbing (importación)",
        "role": "Viewer",
        "mimeType": "application/x-mr2-project"
      }
    ],
    "macOS": {
      "minimumSystemVersion": "11.0",
      "hardenedRuntime": true,
      "entitlements": "packaging/macos/entitlements.plist",
      "dmg": {
        "background": "packaging/macos/dmg-background.png",
        "windowSize": { "width": 660, "height": 420 },
        "appPosition": { "x": 180, "y": 200 },
        "applicationFolderPosition": { "x": 480, "y": 200 }
      }
    },
    "windows": {
      "certificateThumbprint": "<THUMBPRINT>",
      "digestAlgorithm": "sha256",
      "timestampUrl": "http://timestamp.digicert.com",
      "nsis": {
        "installMode": "perMachine",
        "languages": ["Spanish", "English"],
        "displayLanguageSelector": true
      }
    }
  },
  "plugins": {
    "updater": {
      "active": false,
      "endpoints": ["https://updates.pauta.studio/{{target}}/{{arch}}/{{current_version}}"],
      "pubkey": "<MINISIGN_PUBLIC_KEY>"
    }
  }
}
```

**Notas:**

- `targets: "all"` genera lo que soporte la plataforma; en CI se usan `--bundles dmg` o `--bundles msi,nsis` para artefactos deterministas.
- `externalBin` requiere binarios con sufijo de target triple (`ffmpeg-x86_64-apple-darwin`, etc.); Tauri los copia y resuelve.
- La CSP debe permitir `asset:`/`ipc:` pero no `unsafe-eval`; revisar al integrar el reproductor.
- `titleBarStyle: "Overlay"` solo en macOS; en Windows usar decoración nativa o controles propios probados.
- El updater se activa solo cuando exista canal de actualización firmado; por defecto off.
- El esqueleto inicial puede servir `ui/` estático (`frontendDist: "../ui"`); al montar Vite en F2, `frontendDist` pasa a `../ui/dist` y `beforeBuildCommand` a `pnpm --dir ui build`.

### 13.7 Iconos, splash y assets de marca

| Origen (`PAUTA Studio Assets/`) | Destino | Uso |
|---|---|---|
| `PAUOTA_AppIcon.icns` | `src-tauri/icons/PAUOTA_AppIcon.icns` | Icono `.app`/`.dmg`. |
| `PAUOTA_AppIcon.ico` | `src-tauri/icons/PAUOTA_AppIcon.ico` | Icono `.exe`/`.msi`/NSIS. |
| `icon_16x16.png` … `icon_1024x1024.png` | `src-tauri/icons/` y `ui/public/icons/` | Tauri, ventana, PWA, docs. |
| `PAUOTA_logo.svg` | `ui/public/PAUOTA_logo.svg` | Cabecera, splash, acerca de. |
| `PAUOTA_splash.png` | `ui/public/PAUOTA_splash.png` | Splash de arranque. |
| `PAUOTA_app_icon.svg` | `ui/public/icons/PAUOTA_app_icon.svg` | Favicon/ventana. |

- No renombrar los archivos `PAUOTA_AppIcon.*` que usa `tauri.conf.json`; el pipeline de firma depende de ellos.
- Generar `icon.icns`/`icon.ico` estándar con `cargo tauri icon` a partir de `icon_1024x1024.png` si se actualiza la marca, y conservar los `PAUOTA_*` como canónicos.
- El splash debe respetar el tema (oscuro por defecto) y desaparecer cuando la UI esté lista, sin parpadeo blanco.
- El logo de DubCard (`Logo.jpg` 560×160) es independiente del logo de la app.

### 13.8 CI/CD

**`ci.yml` (PR):**

```yaml
name: ci
on: [push, pull_request]
jobs:
  rust:
    strategy:
      matrix:
        os: [macos-14, windows-2022]
    runs-on: ${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
      - uses: dtolnay/rust-toolchain@stable
      - run: cargo fmt --all --check
      - run: cargo clippy --workspace --all-targets -- -D warnings
      - run: cargo check --workspace
      - run: cargo test --workspace
  ui:
    runs-on: ubuntu-22.04
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: pnpm }
      - run: pnpm --dir ui install --frozen-lockfile
      - run: pnpm --dir ui typecheck
      - run: pnpm --dir ui lint
      - run: pnpm --dir ui test -- --run
```

**`release.yml` (tag `v*`):**

- Matriz macOS 14 (universal) y Windows 2022 (x64).
- Descargar/compilar FFmpeg sidecar; verificar checksum.
- `cargo tauri build` con firma; subir `.dmg`, `.msi`, `.exe`, `.app.tar.gz` (updater) y checksums SHA-256.
- Notarizar macOS y hacer `stapler`; firmar Windows y verificar.
- Crear GitHub Release con notas generadas y artefactos.
- Publicar manifiesto de actualización solo si el updater está activo.

**Secretos:**

- `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_APP_PASSWORD`, `APPLE_TEAM_ID`.
- `WINDOWS_CERTIFICATE`, `WINDOWS_CERTIFICATE_PASSWORD`, `WINDOWS_CERTIFICATE_THUMBPRINT`.
- `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (solo si updater).

### 13.9 Matriz de QA de release

| Plataforma | Versiones | Arquitectura | Casos críticos |
|---|---|---|---|
| macOS | 12, 13, 14, 15 | Apple Silicon, Intel/Rosetta | `.dmg`, notarización, fuentes, vídeo, PDF, asociación `.mr2x`. |
| Windows | 10 22H2, 11 23H2/24H2 | x64 | `.msi`, NSIS, UAC, SmartScreen, rutas con acentos, Excel. |
| Pantallas | 1280×720, 1440×900, 1920×1080, 4K | 100/125/150/200 % | Layout, densidad, waveform, matriz. |
| Idiomas | Español (España/México), inglés | — | Acentos, ñ, comillas, fechas. |
| Archivos | CP1252, UTF-8, BOM, CRLF/LF, RTF, DOCX, SRT | — | Round-trip y pérdida de texto. |
| Estrés | 5 000 takes, 20 000 líneas, vídeo 2 h, 500 actores | — | Memoria, scroll, exportación, cancelación. |

**Smoke test manual por release:**

1. Abrir proyecto legacy y comprobar takes/personajes/TC.
2. Pautar 10 takes con `0` y F2; deshacer/rehacer.
3. Reproducir vídeo, hacer seek con F11, loop 7/9/8.
4. Crear gráfico, marcar ST/VO/R/S/O, abrir estadillo.
5. Generar convocatoria, provocar conflicto, exportar RTF.
6. Generar DubCard con 4 y 10 actores.
7. Exportar PDF de atril y XLSX; abrir en visor/Excel.
8. Cerrar sin guardar, recuperar backup.
9. Cambiar tema y densidad; comprobar contraste.
10. Instalar/desinstalar en máquina limpia.

### 13.10 Versionado y definición de “terminado”

- **SemVer** para la app; `0.x` durante el desarrollo, `1.0.0` al declarar paridad.
- `schema_version` de SQLite versionado e independiente; migraciones automáticas con backup.
- Cada release: changelog, checksums, notas de migración y versión mínima de sistema.
- **Definición de terminado de una tarea:**
  1. Código compila en macOS y Windows.
  2. Tests unitarios y de integración pasan.
  3. `cargo fmt`/`clippy` sin warnings; `pnpm typecheck`/`lint` limpios.
  4. Sin `.unwrap()`/`.expect()` en producción de `crates/core`/`src-tauri`.
  5. Documentación de usuario y tooltips actualizados.
  6. Criterio de aceptación de la fase verificado.
  7. Sin regresión en los golden files legacy.

### 13.11 Riesgos de calendario y mitigación

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Códecs legacy (MPEG-2, ProRes, DNxHD) | Alto | Sidecar FFmpeg desde F4; no depender del motor web. |
| Precisión de TC y drop-frame | Alto | Núcleo racional y tests con vectores conocidos; no usar floats. |
| DOCX con estructuras raras | Medio | Importador conservador + previsualización + reporte; fallback a “pegar texto”. |
| PDF con fuentes no embebidas | Medio | Subset y verificación con `pdffonts`; pruebas en Windows. |
| Firma/notarización | Alto | Cuenta Apple y certificado Windows desde F0; CI de release temprano. |
| Rendimiento de matriz | Medio | Virtualización y perfilado desde F5; límite de 5 000 takes. |
| Conflictos de atajos macOS/Windows | Medio | Perfiles y editor de keymap; pruebas de teclado en QA. |

---

## 14. Riesgos y cuestiones abiertas

| # | Cuestión | Impacto | Plan |
|---:|---|---|---|
| 1 | Estructura binaria de `.mr2` no documentada. | Alto | Obtener muestras reales; ingeniería inversa; mientras tanto, `.mr2x` + importación de texto/vídeo. |
| 2 | TC de take legacy: ¿trunca o redondea frames? | Medio | Validar con capturas reales; conservar frames en `.mr2x`; opción de truncado. |
| 3 | Sintaxis de rollos/bobinas. | Medio | Aceptar variantes; conservar líneas desconocidas; validar. |
| 4 | Semántica exacta de los 59 slots de `settings`. | Medio | Preservar todos; exponer los confirmados; test de round-trip. |
| 5 | Offset sobre TC inline/subtítulos. | Medio | Por defecto solo cabeceras; opción explícita. |
| 6 | Redondeo de hora de fin en convocatorias. | Medio | Configurable; validar contra MR2. |
| 7 | Formato exacto de XLM. | Bajo | Exportar XLSX/CSV modernos y XLM legacy validado. |
| 8 | Jerarquía exacta de carpetas de convocatorias. | Bajo | Patrón propuesto; validar y permitir configuración. |
| 9 | RTF con texto oculto y colores. | Medio | Parser RTF conservador; tests con Word. |
| 10 | Límite de personaje 15/20/35. | Bajo | Avisar, no bloquear; default 20. |
| 11 | Regla “un actor por convocatoria” en producciones largas. | Medio | Conservar por defecto; opción avanzada. |
| 12 | Diferencias de nombres/etiquetas (`XLM`, `PUGIN`, `Ctrl+Shi`). | Bajo | Conservar en perfil Classic; corregir en Modern. |

---

## 15. Trazabilidad con las fuentes

| Fuente | Contenido usado | Secciones |
|---|---|---|
| `manual_mr2_texto.txt` cap. 1-3 | Introducción, requisitos, pantallas | 1, 3 |
| cap. 4.1-4.8 | Menús Proyecto/Edición/Formato/Comandos/Vídeo/Ayuda/Ajuste | 3.1-3.8 |
| cap. 5 | Comandos/teclado | 3.9 |
| cap. 6 | Opciones | 3.10 |
| cap. 7-8 | Sync TC y offset | 3.12-3.13 |
| cap. 9 | Barra de proyecto | 3.11 |
| cap. 10-11 | El Gráfico, Estadillo, Convocatorias, DubCard | 4-6 |
| cap. 12 | Formato de texto, takes, subtítulos, backups | 2 |
| cap. 13-14 | Demo/licencia, problemas conocidos | 14 (nota) |
| `cnv_schema.sql`, `cnv_datos.txt` | Tablas Access | 5.1, 7.5, 8 |
| `settings` | 59 valores | 7.1 |
| `1`, `2` | Bancos de macros | 7.2 |
| `macros` | 4 macros | 7.3 |
| `Actores.txt` | Base de actores | 7.4 |
| `PAUTA Studio Assets/` | Iconos, logo, splash y nombres de artefacto | 10.1.1, 12.3, 13.7 |
| Requisitos de producto PAU·TA | Motor 1:1, Studio UI, v2 y empaquetado | 9, 12, 13 |
| Capturas del PDF | Etiquetas, formatos, columnas, RTF, DubCard, backups | 2, 3, 4, 5, 6 |

**Nota sobre el PDF:** las capturas se usaron para confirmar etiquetas y formatos que el texto extraído no conserva (p. ej. `TAKE #1`, `01:00:12`, `*SUBTÍTULO*`, columnas de convocatorias, DubCard). Las páginas citadas son orientativas.

---

## Apéndice A. Atajos clásicos consolidados

| Atajo | Acción |
|---|---|
| `Ctrl+N` | Nuevo proyecto |
| `Ctrl+A` | Abrir proyecto |
| `Ctrl+G` | Guardar |
| `Ctrl+P` | Imprimir |
| `Ctrl+U` | Información del proyecto / copiar ruta de imagen |
| `Ctrl+Q` | Salir |
| `Ctrl+C/X/V/Z` | Copiar/Cortar/Pegar/Deshacer |
| `Ctrl+E` | Seleccionar todo |
| `Ctrl+B` | Buscar/Reemplazar |
| `Ctrl+F` | Re-Pautado desde aquí |
| `Ctrl+R` | Recuperar auto-guardado |
| `Ctrl+I` | Cargar vídeo |
| `Ctrl+H` | Esconder texto eliminado |
| `Ctrl+J/S/D/L/K` | Negrita/Subrayado/Tachado/Cursiva/Eliminar formato |
| `Ctrl+T/W/Y` | Resaltar color/amarillo/cyan |
| `Ctrl+F1`…`Ctrl+F4` | Macros |
| `F1` | Sustituir por `/(TC)` |
| `F2` | Ciclo SOLO TC / REPLACE TC / OFF |
| `F3` | Subtítulos: añadir TC |
| `F4` | Cortar + personaje + CA-SE |
| `F7` | Copiar personaje sin cortar |
| `F8` | Cortar + último personaje |
| `F9` | Arreglar `*` |
| `F11` | Ir a TC seleccionado |
| `F12` | Cambio de secuencia |
| `0` | Cortar take / insertar take |
| `1/3` | ±5 s |
| `4/6` | ±5 min |
| `2` | Play |
| `5` | Pausa |
| `7/8/9` | Velocidad/volumen/loop |
| `.` | TC corto |

**Atajos de PAU·TA Studio (perfil Studio):**

| Atajo | Acción |
|---|---|
| `Cmd/Ctrl+K` | Paleta de comandos (en Classic: `Ctrl+Shift+K`; `Ctrl+K` = Eliminar formato). |
| `Cmd/Ctrl+1…6` | Editor, El Gráfico, Estadillo, Convocatorias, DubCard, Ajustes. |
| `Cmd/Ctrl+Shift+R` | Crear take de revisión (`14A`, `14B`…). |
| `Cmd/Ctrl+Shift+D` | Comparar revisión con su base. |
| `Cmd/Ctrl+Shift+Enter` | Modo enfoque. |
| `Cmd/Ctrl+Shift+V` | Ventana de vídeo independiente. |
| `?` | Ayuda de atajos. |

**Nota macOS [P]:** se acepta `Cmd` como equivalente de `Ctrl` para los atajos de edición, pero el perfil Classic mantiene `Ctrl` y muestra ambas posibilidades. Los atajos de una sola tecla (`F1`…`F12`, numpad) se conservan.

---

## Apéndice B. Ejemplos canónicos

### B.1 Guión con takes y personajes

```text
-----------------------------------------------------------------------------------
TAKE #1
01:00:12
*NATALIE*	El avión está a punto de aterrizar.
*SASHA*	Lo esperaremos en el aeropuerto.
*NATALIE*	(ON) No tardará.

-----------------------------------------------------------------------------------
TAKE #2
01:00:25
*JACK*	¿Dónde está el equipaje?
```

### B.2 Subtítulo

```text
*SUBTÍTULO*	00:44:25:00 / 00:44:27:00 / The plane is landing. / El avión está aterrizando.
```

### B.3 Cambio de secuencia

```text
--[CA-SE]--
```

### B.4 TC corto

```text
(02)
(02:24)
```

### B.5 SRT esperado

```srt
1
00:00:14,000 --> 00:00:16,000
Estamos cerrando, eh...
```

### B.6 Convocatoria RTF (esquema)

```text
CONVO: 06/08/2018 MAÑANA
TÉCNICO: Nico   SALA: 1
AYUDANTE: ...
DIRECTOR: ...
TRADUCTOR: ...
MEZCLADOR: ...
TÍTULO: Asesinato en Manhattan DEMO   TOTALES: 76

FECHA: 06/08/2018
08:30  Juan Perez [76 Takes]
       MARTA (76)
       001-003 007-008 011-014 ...

12:00  Jorge García [33 Takes]
       POLICIA (R), TAXI (6), ...
       001-003 006-008 ...
```

---

## Apéndice C. Inventario de fuentes

| Archivo | Bytes | Contenido |
|---|---:|---|
| `_referencia_original/manual_mr2_texto.txt` | 50 387 | Manual v3.3 rev.17, 1416 líneas. |
| `_referencia_original/cnv_schema.sql` | 1 227 | Esquema Access (Estadillo, Proyecto, Agenda). |
| `_referencia_original/settings` | 509 | 59 valores lógicos, 60 líneas físicas. |
| `_referencia_original/1` | 294 | Banco 1, 44 valores. |
| `_referencia_original/2` | 285 | Banco 2, 44 valores. |
| `_referencia_original/macros` | 46 | 4 pares macro/flag. |
| `_referencia_original/Actores.txt` | 135 | 10 actores de ejemplo. |
| `_referencia_original/cnv` | 212 992 | Base Access Jet 4.0. |
| `_referencia_original/cnv_datos.txt` | 259 | Cabeceras de tablas, sin filas. |
| `_referencia_original/volcado_archivos.txt` | 29 899 | Volcado consolidado (incluye binario `cnv`). |
| `MR2-DUBBING/Manual MR2-Dubbing.pdf` | 13 437 280 | 60 páginas; capturas de UI. |

**Hashes de referencia (SHA-1):**

```text
settings   a3833c8d0e02980ed4ce676c7384754bae16051a
1          f8612ad5bf3b1684906b5b25d3f111cd71588056
2          95ef62a8b9de44573ba6840c5241d30859ef4936
macros     2b9d44958a12cd5c3536b2bc45f16d6f161ded7b
Actores    9c617b713695e755c4cf8438636b204bfe656ce0
cnv        0fac56e13974cab52d6df3bb903a110f676ce5bc
```

---

## Apéndice D. Decisiones de nomenclatura

- Se conservan los nombres legacy en la UI Classic: `El Gráfico`, `Estadillo`, `Convocatorias`, `Ajuste`, `Pautado Automático Adaptativo`, `Re-Pautado`, `PEGAR TAKE`, `SOLO TC`, `REPLACE TC`.
- Se corrigen solo en el perfil Modern o en tooltips: `PUGIN` → `PLUGIN`, `XLM` → `XLM (Excel)` con explicación, `Ctrl+Shi` → `Ctrl+Shift`.
- Los archivos y rutas legacy no se renombran.
- Los términos “toma” y “take” se usan como sinónimos; la UI prefiere “take”.

---

## Apéndice E. Checklist de paridad antes de declarar “100 % compatible”

- [ ] Abrir un `.txt` real de MR2 y contar takes/personajes como MR2.
- [ ] Abrir un `.rtf` real con formato, colores y texto oculto.
- [ ] Ejecutar “Forzar restaurar” y comparar con MR2.
- [ ] Insertar takes con `0`, F2, F3, F7, F8, F4, F9, F12, F1, F11.
- [ ] Pautado adaptativo con los mismos parámetros y comparar líneas/takes.
- [ ] Re-pautado `Ctrl+F`.
- [ ] Backup y recuperación.
- [ ] Sincronía TC y offset con un vídeo real.
- [ ] Gráfico con marcas ST/VO/R/S/O y totales.
- [ ] Estadillo de 10 secciones y tiempo estimado.
- [ ] Reparto automático de documental.
- [ ] Convocatorias con varios actores/personajes y conflictos.
- [ ] RTF de convocatoria y jerarquía de carpetas.
- [ ] DubCard BMP con logo 560×160 y 4-10 actores.
- [ ] `settings`, bancos, macros y `Actores.txt` round-trip.
- [ ] Atajos clásicos sin regresiones.
- [ ] Exportaciones XLM/SRT/Office.
- [ ] Comportamiento con nombres >15/20/35 caracteres.
- [ ] Rollos/bobinas y cambios de secuencia.
- [ ] Texto nuevo por color.

---

## Apéndice F. Checklist de PAU·TA Studio y empaquetado

**Interfaz**

- [ ] Barra lateral con Editor/Vídeo, El Gráfico, Estadillo, Convocatorias, DubCard y Ajustes; atajos `Cmd/Ctrl+1…6`.
- [ ] Tema oscuro `studio-dark` y claro `studio-light` con tokens, sin flash y con contraste AA.
- [ ] Editor con `Courier Prime` a 60 caracteres; gráfico y TC con `JetBrains Mono` tabular.
- [ ] Paleta `Cmd+K` / `Ctrl+K` con prefijos, recientes, atajos y ejecución por teclado.
- [ ] Contador en vivo: takes, efectivos, revisiones, líneas, diálogo, personajes y sin TC.
- [ ] Rail de takes, Inspector, barra de estado y modo enfoque.
- [ ] Vídeo + waveform sincronizados; clic en waveform mueve el cursor del guion.
- [ ] Matriz virtualizada con marcas ST/VO/R/S/O, colores y páginas de 49.
- [ ] Convocatorias con conflictos en rojo, takes restantes, hora de fin y barra de sala.
- [ ] DubCard con vista previa y 4-10 actores.
- [ ] Ajustes con legacy, atajos, temas, backups y avanzado.
- [ ] Navegación completa por teclado, foco visible, `aria-live` en contadores y notificaciones.
- [ ] Multi-ventana: vídeo, gráfico y ajuste flotante.
- [ ] 5 000 takes y 2 h de vídeo sin bloquear la UI.

**Empaquetado**

- [ ] `src-tauri/icons/` contiene `PAUOTA_AppIcon.icns`, `PAUOTA_AppIcon.ico` y PNG 16-1024.
- [ ] `ui/public/` contiene logo, splash e iconos de interfaz.
- [ ] `tauri.conf.json` usa `productName: "PAU·TA"` e `identifier: "com.pauta.studio"`.
- [ ] macOS: `.app` universal (arm64 + x86_64), `.dmg` con fondo y posiciones, firmado, notarizado y `stapler` aplicado.
- [ ] Windows: `.msi` y `.exe` NSIS, firmados, con UAC, accesos directos y desinstalador.
- [ ] Asociaciones `.mr2x` (editor) y `.mr2` (viewer/importación) registradas sin secuestrar asociaciones existentes.
- [ ] Sidecar FFmpeg incluido y firmado en ambas plataformas.
- [ ] Instalación limpia, actualización sobre versión anterior y desinstalación sin pérdida de proyectos.
- [ ] Checksums SHA-256 y notas de release publicados.
- [ ] Smoke test de 13.9 completado en macOS y Windows.

---

**Fin de la especificación.**
