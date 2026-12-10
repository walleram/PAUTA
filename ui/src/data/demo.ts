import type {
  CastMember,
  Convocation,
  MacroDef,
  ProjectTeam,
  SettingsSummary,
  TakeState,
} from "../types";

export const demoProject = {
  title: "ASESINATO EN MANHATTAN",
  subtitle: "Largometraje · Doblaje español",
  team: {
    director: "Nico Ferrer",
    assistant: "Marta Ruiz",
    translator: "Elena Sanz",
    mixer: "Jorge Peña",
  } satisfies ProjectTeam,
  fps: "25",
  dropFrame: false,
  revisionPolicy: "latest" as const,
};

export const demoSettings: SettingsSummary = {
  canonical: true,
  slots: 59,
  secondsStep: 5,
  minutesStep: 5,
  backupIntervalSeconds: 300,
  graphLines: 49,
  takesPerHour: 10,
  takesPerHourBandaAparte: 30,
  dubcardActors: 8,
  maxCharacterLength: 20,
  subtitles: ["INSERTO", "SUBTÍTULO", "TÍTULO"],
  officeHeader: "MR2-DUBBING",
};

export const demoCast: CastMember[] = [
  { character: "NATALIE", actor: "Ana Lindo", color: "#00b050", pending: 0 },
  { character: "SASHA", actor: "Jorge García", color: "#ffff00", pending: 1 },
  { character: "JACK", actor: "Pedro González", color: "#0000ff", pending: 0 },
  { character: "MARTA", actor: "Eva López", color: "#ff0000", pending: 1 },
  { character: "NARRADOR", actor: "Augusto Grande", color: "#ff8000", pending: 0 },
  { character: "POLICÍA", actor: "Carlos Fernández", color: "#7030a0", pending: 0 },
  { character: "SUBTÍTULO", actor: "Silvia Pinos", color: "#00b0f0", pending: 2 },
];

export const demoTakeStates: Record<string, TakeState> = {
  "18": "missing-tc",
  "19": "pending",
};

export const demoScript = `-----------------------------------------------------------------------------------
TAKE #1
01:00:12
*NATALIE*	El avión está a punto de aterrizar.
*SASHA*	Lo esperaremos en el aeropuerto.
*NATALIE*	(ON) No tardará.

-----------------------------------------------------------------------------------
TAKE #2
01:00:25
*JACK*	¿Dónde está el equipaje de la señora?

-----------------------------------------------------------------------------------
TAKE #3
01:00:41
*NATALIE*	Jack, llevas media hora mirando esa maleta.
*JACK*	Es que no me fío de nadie en esta ciudad.

-----------------------------------------------------------------------------------
TAKE #4
01:00:58
*MARTA*	El vuelo de conexión sale a las seis.

-----------------------------------------------------------------------------------
TAKE #5
01:01:12
*NARRADOR*	Nadie recordaba haber visto aquel maletín.

-----------------------------------------------------------------------------------
TAKE #6
01:01:30
*SASHA*	¿Seguro que es el mismo vuelo?
*MARTA*	Seguro. Pasaporte y billete, por favor.

-----------------------------------------------------------------------------------
TAKE #7
01:01:48
*POLICÍA*	No se mueva. Registro de equipajes.

-----------------------------------------------------------------------------------
TAKE #8
01:02:03
*NATALIE*	(AD LIBS) Esto no estaba aquí antes.

-----------------------------------------------------------------------------------
TAKE #9
01:02:22
*JACK*	Marta, llama a la torre.
*MARTA*	No hay cobertura en el hangar.

-----------------------------------------------------------------------------------
TAKE #10
01:02:40
*NARRADOR*	La puerta de embarque se cerró cinco minutos antes.

-----------------------------------------------------------------------------------
ROLLO #2
TAKE #11
01:02:56
*SASHA*	Hay algo escrito en el asa de la maleta.

-----------------------------------------------------------------------------------
TAKE #12
01:03:11
*NATALIE*	Es el nombre de mi padre.
*POLICÍA*	Entonces tendrá que acompañarme.

-----------------------------------------------------------------------------------
TAKE #13
01:03:29
*MARTA*	(CP) No, esperen. Todavía podemos explicarlo.

-----------------------------------------------------------------------------------
TAKE #14
01:03:47
*JACK*	La cinta del aeropuerto lo cambia todo.

-----------------------------------------------------------------------------------
TAKE #15
01:04:02
*JACK*	¿Dónde está el equipaje de la señora?
*NATALIE*	Ya no importa. Nos vamos.

-----------------------------------------------------------------------------------
TAKE #16
01:04:19
*NARRADOR*	Nadie subió al avión aquella noche.

-----------------------------------------------------------------------------------
TAKE #17
01:04:38
*MARTA*	¿Seguro que es el mismo vuelo?
*POLICÍA*	Seguro. Pasaporte y billete, por favor.

-----------------------------------------------------------------------------------
TAKE #18
*SASHA*	La grabación termina aquí.

-----------------------------------------------------------------------------------
TAKE #19
01:05:12
*NATALIE*	(ON) ¿Ha terminado todo?
*NARRADOR*	Sí. La sala queda en silencio.

TAKE #20
01:05:31
*SUBTÍTULO*	01:05:31 / 01:05:35 / The end. / Fin.
`;

export const demoAgenda: Convocation[] = [
  {
    id: "06-08-manana-1",
    date: "06/08/2026",
    shift: "Mañana",
    room: "Sala 1",
    technician: "Nico",
    assignments: [
      {
        actor: "Ana Lindo",
        characters: ["NATALIE"],
        takes: 6,
        startMinute: 8 * 60 + 30,
        takesPerHour: 10,
      },
      {
        actor: "Jorge García",
        characters: ["SASHA"],
        takes: 4,
        startMinute: 9 * 60 + 6,
        takesPerHour: 10,
      },
      {
        actor: "Eva López",
        characters: ["MARTA"],
        takes: 5,
        startMinute: 9 * 60 + 30,
        takesPerHour: 10,
      },
    ],
  },
  {
    id: "06-08-tarde-2",
    date: "06/08/2026",
    shift: "Tarde",
    room: "Sala 2",
    technician: "Lucía",
    assignments: [
      {
        actor: "Pedro González",
        characters: ["JACK"],
        takes: 5,
        startMinute: 15 * 60 + 30,
        takesPerHour: 10,
      },
      {
        actor: "Carlos Fernández",
        characters: ["POLICÍA"],
        takes: 3,
        startMinute: 16 * 60,
        takesPerHour: 10,
      },
    ],
  },
  {
    id: "07-08-manana-1",
    date: "07/08/2026",
    shift: "Mañana",
    room: "Sala 1",
    technician: "Nico",
    assignments: [
      {
        actor: "Augusto Grande",
        characters: ["NARRADOR"],
        takes: 4,
        startMinute: 8 * 60 + 30,
        takesPerHour: 10,
      },
      {
        actor: "Silvia Pinos",
        characters: ["SUBTÍTULO"],
        takes: 1,
        startMinute: 8 * 60 + 54,
        takesPerHour: 10,
      },
    ],
  },
];

export const macroBank: MacroDef[] = [
  { id: "F1", key: "F1", label: "/(TC)", hint: "Sustituir hasta el siguiente personaje", group: "texto" },
  { id: "F2", key: "F2", label: "Modo TC", hint: "SOLO TC → REPLACE TC → OFF", group: "tiempo" },
  { id: "F3", key: "F3", label: "TC subtítulo", hint: "Añadir TC IN / TC OUT", group: "tiempo" },
  { id: "F4", key: "F4", label: "Cortar + CA-SE", hint: "Cortar take, personaje y cambio de secuencia", group: "estructura" },
  { id: "F5", key: "F5", label: "(ON)", hint: "Insertar marca ON", group: "ajuste" },
  { id: "F6", key: "F6", label: "(OFF)", hint: "Insertar marca OFF", group: "ajuste" },
  { id: "F7", key: "F7", label: "Copiar personaje", hint: "Copiar *PERSONAJE* + TAB", group: "edición" },
  { id: "F8", key: "F8", label: "Cortar take", hint: "Cortar e insertar el último personaje", group: "estructura" },
  { id: "F9", key: "F9", label: "Arreglar *", hint: "Envolver la selección en asteriscos", group: "texto" },
  { id: "F10", key: "F10", label: "Nuevo take", hint: "Insertar cabecera de take y TC", group: "estructura" },
  { id: "F11", key: "F11", label: "Ir a TC", hint: "Mover el vídeo al TC seleccionado", group: "tiempo" },
  { id: "F12", key: "F12", label: "Cambio secuencia", hint: "Insertar --[CA-SE]--", group: "estructura" },
];

export const insertMacros = [
  { id: "ctrl-f1", key: "Ctrl F1", text: "*AMBIENTE*", appendTab: true },
  { id: "ctrl-f2", key: "Ctrl F2", text: "*VO*", appendTab: true },
  { id: "ctrl-f3", key: "Ctrl F3", text: "**", appendTab: true },
  { id: "ctrl-f4", key: "Ctrl F4", text: "**", appendTab: true },
];

export const actorPool = Array.from(new Set(demoCast.map((member) => member.actor))).filter(Boolean);

export const accessKey = "demo";
