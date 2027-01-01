// server/seeds/helpTranslations/es/learning.js
// seeds/help/learning.js in Spanish, by slug. Draft (beta) like the rest of the Spanish.

module.exports = {
  'my-training': {
    title: 'Tomar tu capacitación',
    overview: 'La capacitación que te asignaron aparece bajo tu nombre, con su fecha límite. Casi siempre es algo para leer o ver, seguido de un examen corto.',
    steps: [
      { title: 'Mira qué tienes asignado', description: '<p>Toca tu nombre en la barra de menú y luego <strong>Mi capacitación</strong>. Las capacitaciones vencidas están marcadas. Toca una para abrirla.</p>' },
      { title: 'Revisa el contenido', description: '<p>Mira el video o lee el documento, y toca <strong>Marcar el contenido como visto</strong>.</p>' },
      { title: 'Haz el examen', description: '<p>Toca <strong>Empezar el examen</strong>, responde cada pregunta y toca <strong>Enviar examen</strong>. Ves tu calificación al momento. Si no pasaste, puedes intentarlo de nuevo mientras te queden intentos.</p>' },
      { title: 'Respuestas que alguien revisa', description: '<p>Una respuesta escrita o una tarea práctica la revisa una persona. La capacitación aparece como enviada a revisión hasta que la aprueban.</p>' }
    ],
    additionalContent: '<p>Una capacitación periódica regresa según su calendario, por ejemplo cada año, con una nueva fecha límite.</p>'
  },
  'who-can-run-what': {
    title: 'Ver quién puede operar qué, y autorizar personas',
    overview: 'Cada {{line}} y cada habilidad de tu planta, con las personas autorizadas en ella y quiénes de ellas están en turno ahora. Donde nadie en turno está autorizado, lo dice.',
    steps: [
      { title: 'Ábrelo', description: '<p>Abre <strong>Gestión &gt; Quién puede operar qué</strong>. Una etiqueta marca quién está <strong>En turno</strong>; <strong>Nadie en turno</strong> marca una {{line}} o una habilidad en la que las personas en turno ahora no están autorizadas.</p>' },
      { title: 'Autoriza a alguien', description: '<p>Toca <strong>Autorizar a alguien</strong>, elige la <strong>Persona</strong>, en qué (<strong>En</strong>: una {{line}} o una habilidad) y, donde vence, el último día, y toca <strong>Autorizar</strong>.</p>' },
      { title: 'Retira una autorización', description: '<p>Toca <strong>Retirarla</strong> junto al nombre y di por qué. Queda en el registro.</p>' }
    ],
    additionalContent: '<p>Las habilidades son la lista propia de tu planta, en Configuración de planta, Listas.</p>'
  },
  'create-training': {
    title: 'Escribir una capacitación y su examen',
    overview: 'Una capacitación es contenido en secciones (un video, un documento, un enlace o texto escrito en la app) con un examen opcional. Se puede asignar a la gente una vez publicada.',
    steps: [
      { title: 'Créala', description: '<p>Abre <strong>Gestión &gt; Gestión de capacitación</strong> y toca <strong>Crear capacitación</strong>. Ponle un título, una categoría y cuántos minutos toma.</p>' },
      { title: 'Agrega el contenido', description: '<p>Toca <strong>Agregar sección</strong> para cada parte y elige su tipo: la dirección de un video (YouTube o Vimeo), un documento que subes, un enlace externo o texto que escribes aquí.</p>' },
      { title: 'Agrega un examen', description: '<p>Activa <strong>Activar examen</strong> y toca <strong>Agregar pregunta</strong>. Una pregunta puede ser de opción múltiple, de verdadero o falso, una respuesta escrita o una tarea práctica que alguien aprueba. Define la <strong>Calificación mínima (%)</strong> y el <strong>Máximo de intentos</strong>.</p>' },
      { title: 'Publícala', description: '<p>Toca <strong>Guardar capacitación</strong> y luego <strong>Publicar</strong>. Un borrador no se puede asignar.</p>' }
    ]
  },
  'assign-training': {
    title: 'Asignar capacitación y seguir el avance',
    overview: 'La capacitación llega a la gente de tres formas: asignada a una persona, ligada a un rol para que la reciban todos los que lo tienen, o como plan de inducción para personas nuevas. Los reportes muestran quién terminó y quién está vencido.',
    steps: [
      { title: 'Asigna a personas', description: '<p>En <strong>Asignaciones</strong>, en <strong>Individual</strong>, elige la capacitación, las personas y una fecha límite, y toca <strong>Asignar capacitación</strong>. <strong>Hacerla periódica</strong> la repite según un calendario.</p>' },
      { title: 'Lígala a un rol', description: '<p>En <strong>Por rol</strong>, elige un rol y toca <strong>Agregar capacitaciones</strong>. Indica si cada una es obligatoria, cada cuánto se repite y cuántos días tiene la gente para terminarla.</p>' },
      { title: 'Planea la inducción', description: '<p>En <strong>Inducción</strong>, una plantilla organiza las primeras semanas de una persona nueva en un rol por fases, cada una con sus capacitaciones, un día de inicio y una duración.</p>' },
      { title: 'Sigue el avance', description: '<p><strong>Reportes</strong> muestra el avance de cada capacitación y de cada persona, lo vencido y los resultados de los exámenes. <strong>Exportar CSV</strong> lo guarda en un archivo.</p>' },
      { title: 'Revisa respuestas', description: '<p>Abre el intento de examen de una persona para leer sus respuestas escritas y sus tareas prácticas, y toca <strong>Aprobar</strong> o <strong>Rechazar</strong>.</p>' }
    ]
  },
  'document-control': {
    title: 'Llevar los documentos controlados',
    overview: 'Control de documentos guarda manuales, procedimientos e instrucciones de trabajo en un solo lugar, cada uno con sus revisiones y una fecha de revisión, ligado al equipo del que trata.',
    steps: [
      { title: 'Sube un archivo', description: '<p>Abre <strong>Operación &gt; Control de documentos</strong> y toca <strong>Subir documento</strong>. Elige el archivo, ponle un título y una categoría, y una fecha de revisión si la tiene.</p>' },
      { title: 'O escríbelo aquí', description: '<p><strong>Crear artículo</strong> escribe un procedimiento en la app, con un resumen y pasos numerados.</p>' },
      { title: 'Lígalo al equipo', description: '<p>Liga el documento a los activos donde aplica. La gente lo encuentra entonces en <strong>Documentos de {{Line}}</strong>, en la tarjeta de esa {{line}} en el tablero.</p>' },
      { title: 'Reemplázalo con una nueva revisión', description: '<p>Abre el historial de versiones del documento y toca <strong>Subir nueva revisión</strong>. Di qué cambió. La gente ve la última revisión; las anteriores se conservan.</p>' },
      { title: 'Mantenlos revisados', description: '<p>El filtro <strong>Revisión</strong> muestra los documentos cuya fecha de revisión está próxima o vencida.</p>' },
      { title: 'Aprueba una nueva revisión', description: '<p>Donde tu planta lo pide (Configuración de planta, Reglas), una nueva revisión muestra <strong>Espera aprobación</strong> en el historial de versiones, y la versión anterior sigue siendo la que se usa. Alguien que puede aprobar documentos, que no sea quien la subió, toca <strong>Aprobar</strong>.</p>' },
      { title: 'Di quién debe leerlo', description: '<p>En el historial de versiones, elige los roles en <strong>Quién debe leerlo</strong>. Su gente encuentra el documento en "Me espera" hasta que toca <strong>Leído y entendido</strong>. Una nueva revisión les pide de nuevo. El historial dice quién leyó la versión que se usa.</p>' },
      { title: 'Guarda una vista', description: '<p>La página abre como la dejaste. Toca <strong>Guardar esta vista</strong> y ponle nombre para volver después a los mismos filtros: queda en <strong>Mis vistas</strong>.</p>' }
    ]
  },
  'ask-merlin': {
    title: 'Preguntarle a {{ai}} sobre tu planta',
    overview: '{{ai}} es el asistente que viene con la app. Pregúntale con tus palabras sobre los registros de la planta: qué está abierto, qué resolvió un problema la última vez, qué causas regresan. Busca la respuesta en los registros que tú puedes ver.',
    steps: [
      { title: 'Pregunta', description: '<p>Abre <strong>{{ai}} (asistente)</strong> en la barra de menú y escribe tu pregunta. Nombra la {{line}} y el periodo cuando puedas: "¿Qué resolvió los atorones en la Línea 2 el mes pasado?"</p>' },
      { title: 'Revisa de dónde salió la respuesta', description: '<p>Cada respuesta muestra las consultas que hizo {{ai}}. Ábrelas para ver los registros que hay detrás.</p>' },
      { title: 'Guarda o deja una conversación', description: '<p>Tus conversaciones aparecen a un lado. Empieza una <strong>Nueva conversación</strong> para un tema nuevo; cambia el nombre de las anteriores o archívalas.</p>' }
    ],
    additionalContent: '<p>{{ai}} puede equivocarse. Para lo que importa, abre el registro que señala antes de actuar. Los tiempos en sus respuestas son los que la gente registró, no mediciones de las {{lines}}.</p>'
  },
  'merlin-settings': {
    title: 'Enseñarle a {{ai}} sobre tu planta',
    overview: '{{ai}} responde con los registros de la planta. Las entradas de conocimiento agregan lo que los registros no dicen: cómo nombra las cosas tu planta, sus reglas y lo que {{ai}} siempre o nunca debe sugerir.',
    steps: [
      { title: 'Abre los ajustes', description: '<p>Abre <strong>{{ai}} (asistente)</strong> en la barra de menú y toca <strong>Conocimiento de {{ai}}</strong>.</p>' },
      { title: 'Agrega una entrada de conocimiento', description: '<p>En <strong>Conocimiento</strong>, toca <strong>Agregar entrada</strong>. Ponle un título, una categoría y el texto. Deja los roles vacíos para todos, o elige los roles a los que aplica.</p>' },
      { title: 'Apaga una entrada', description: '<p>El ojo junto a una entrada la apaga sin eliminarla: {{ai}} deja de leerla, y se queda en la lista.</p>' },
      { title: 'Dale documentos', description: '<p>En <strong>Documentos</strong>, sube los manuales que {{ai}} puede citar. Muestra la página de donde salió una respuesta.</p>' },
      { title: 'Vigila el costo', description: '<p><strong>Costo de IA</strong>, en la página de {{ai}}, muestra cuánto cuestan las preguntas, por modelo y por día, cuando {{ai}} usa un servicio de IA de pago.</p>' }
    ],
    additionalContent: '<p>En <strong>Modelos de IA</strong>, un administrador agrega la clave de un servicio de IA de pago y elige los modelos que usa {{ai}}. Una planta puede en cambio usar {{ai}} con su propio servidor de IA, para que nada salga del edificio; eso se configura en el servidor, y el README que viene con el código explica cómo.</p>'
  }
};
