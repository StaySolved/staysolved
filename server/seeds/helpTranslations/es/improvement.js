// server/seeds/helpTranslations/es/improvement.js
// seeds/help/improvement.js in Spanish, by slug. Draft (beta) like the rest of the Spanish.

module.exports = {
  'report-a-safety-incident': {
    title: 'Reportar un incidente de seguridad o un casi accidente',
    overview: 'Cualquiera puede reportar una lesión, un casi accidente, un peligro, un derrame, un incendio o un daño. Un casi accidente que se reporta se puede corregir antes de que alguien se lastime. Primero consigue ayuda para quien esté lastimado; reporta después.',
    steps: [
      { title: 'Un casi accidente en dos toques', description: '<p>En <strong>Reportar incidente de seguridad</strong> (o el Resumen de seguridad), toca <strong>Reportar un casi accidente</strong>, di <strong>¿Qué pudo haber pasado?</strong>, elige <strong>Dónde</strong> si quieres, y toca <strong>Enviar</strong>. Se reporta en el momento, a tu nombre, y se revisa como cualquier otro incidente. Para más detalle, usa el formulario completo.</p>' },
      { title: 'Abre el formulario', description: '<p>Abre <strong>Operación &gt; Reportar incidente de seguridad</strong>.</p>' },
      { title: 'Di de qué tipo fue', description: '<p>Elige de qué tipo fue, por ejemplo una lesión, un casi accidente o un peligro. El formulario pregunta entonces solo lo que importa para ese tipo. Los tipos son la lista propia de tu planta (Configuración de planta, Listas): cada uno cuenta como uno de siete, así un tipo como "Resbalón o tropiezo" que cuenta como lesión pregunta quién se lastimó.</p>' },
      { title: 'Di qué pasó', description: '<p>Indica la fecha, la hora y el lugar: elige una de las áreas o {{lines}} de tu planta, o <strong>En otro lugar</strong> y dilo en palabras. Describe qué pasó y qué se hizo de inmediato. Agrega testigos y fotos si los tienes.</p>' },
      { title: 'Envíalo', description: '<p>Toca <strong>Reportar incidente</strong>. Los responsables de seguridad lo ven al momento.</p>' }
    ]
  },
  'investigate-a-safety-incident': {
    title: 'Investigar y cerrar un incidente de seguridad',
    overview: 'A cada reporte se le da seguimiento: qué lo causó, qué evitará que se repita, quién lo hace y para cuándo. Un incidente se cierra cuando sus acciones están hechas.',
    steps: [
      { title: 'Encuentra el incidente', description: '<p><strong>Operación &gt; Resumen de seguridad</strong> muestra los incidentes abiertos y los que llevan más de 30 días abiertos. <strong>Operación &gt; Registro de incidentes</strong> los muestra todos. Abre uno para leer el reporte.</p>' },
      { title: 'Registra la investigación', description: '<p>En la pestaña <strong>Investigación</strong>, toca <strong>Agregar investigación</strong>. Elige la <strong>Causa raíz</strong> y los <strong>Factores que contribuyeron</strong>, escribe los hallazgos y toca <strong>Guardar investigación</strong>.</p>' },
      { title: 'Agrega acciones correctivas', description: '<p>Toca <strong>Agregar acción</strong> para cada cosa por hacer. Indica si es inmediata, a corto plazo o a largo plazo, a quién se asigna y la fecha meta. Es una acción de esa persona: aparece en su lista en Operación, Acciones, y como atrasada cuando la fecha ya pasó. Su estado va de Pendiente a Completada, y a Verificada cuando alguien que administra incidentes la revisó. Un incidente se cierra cuando todas sus acciones están verificadas.</p>' },
      { title: 'Ciérralo', description: '<p>Cuando las acciones estén hechas, toca <strong>Cerrar incidente</strong>.</p>' }
    ],
    additionalContent: '<p>Los nombres y los datos médicos de las personas involucradas se muestran solo a los roles que pueden verlos. <strong>Exportar</strong> guarda la lista en un archivo.</p>'
  },
  'kaizen-ideas': {
    title: 'Proponer una mejora',
    overview: 'Quienes hacen el trabajo ven qué desperdicia tiempo, material o esfuerzo. {{kaizen}} es donde lo dicen: una idea corta, visible para todos, por la que los demás pueden votar.',
    steps: [
      { title: 'Envía tu idea', description: '<p>Abre <strong>Operación &gt; Enviar una idea</strong>. Ponle un título corto y descríbela. Elige el <strong>Área de impacto</strong> (costo, calidad, seguridad o productividad) y la <strong>Prioridad</strong>, y toca <strong>Enviar sugerencia</strong>.</p>' },
      { title: 'Mira lo que otros propusieron', description: '<p><strong>Operación &gt; Ver sugerencias</strong> muestra cada idea con su estado, desde por revisar hasta hecha.</p>' },
      { title: 'Vota', description: '<p>Vota por una idea con me gusta, me encanta o no me gusta. Las ideas con más puntos suben en la lista. Toca de nuevo para cambiar tu voto.</p>' },
      { title: 'Mira quién participa', description: '<p><strong>Operación &gt; Participantes</strong> muestra quién ha propuesto más y a quién le aprobaron ideas.</p>' },
      { title: 'Guarda una vista', description: '<p>La página abre como la dejaste. Toca <strong>Guardar esta vista</strong> y ponle nombre para volver después a los mismos filtros: queda en <strong>Mis vistas</strong>.</p>' }
    ]
  },
  'kaizen-review': {
    title: 'Revisar las ideas de mejora',
    overview: 'Los revisores deciden sobre cada idea y la mueven hasta que está hecha, para que quien la propuso vea qué pasó con ella.',
    steps: [
      { title: 'Encuentra las ideas pendientes', description: '<p>Abre <strong>Operación &gt; Ver sugerencias</strong> y filtra por <strong>Por revisar</strong>.</p>' },
      { title: 'Decide', description: '<p>Abre una idea y toca <strong>Aprobar</strong> o <strong>Rechazar</strong>. Dile a quien la propuso por qué.</p>' },
      { title: 'Dale seguimiento', description: '<p>Toca <strong>Empezar a implementarla</strong> cuando empiece el trabajo y <strong>Marcar como hecha</strong> cuando termine. Al iniciarla se vuelve una acción tuya: está en tu lista en Operación, Acciones, donde se le puede poner un día o dársela a otra persona, y queda hecha cuando la idea se marca como hecha. Todos ven el cambio de estado.</p>' },
      { title: 'Di lo que ahorró', description: '<p>Cuando un kaizen está hecho, quien administra kaizen o quien lo propuso toca <strong>Decir lo que ahorró</strong>: en palabras, y cuánto con en qué se cuenta donde se sabe (por ejemplo 40 horas al año). La lista suma lo que ahorraron los kaizen, por en qué se cuenta.</p>' }
    ]
  },
  'six-s-audit': {
    title: 'Hacer una auditoría {{sixs}}',
    overview: 'Una auditoría {{sixs}} califica un área con sus propias preguntas de Clasificar, Ordenar, Limpiar, Estandarizar, Sostener y Seguridad. Hecha según un calendario, las calificaciones muestran si el área mantiene su estándar.',
    steps: [
      { title: 'Elige una auditoría', description: '<p>Abre <strong>Operación &gt; Auditorías</strong>. <strong>Por hacer</strong> lista la auditoría de cada área, primero las que tocan. Toca <strong>Empezar</strong>.</p>' },
      { title: 'Califica cada pregunta', description: '<p>Recorre el área y califica cada pregunta. Agrega una nota bajo una calificación que necesite explicación, para que el equipo sepa qué corregir. <strong>Guardar las respuestas</strong> guarda lo que llevas.</p>' },
      { title: 'Termina', description: '<p>Escribe tus recomendaciones y toca <strong>Terminar</strong>. La auditoría aparece en <strong>Hechos</strong> con su calificación.</p>' }
    ]
  },
  'six-s-areas': {
    title: 'Configurar las auditorías {{sixs}} y seguir las calificaciones',
    overview: 'Cada área tiene una auditoría con sus propias preguntas, cada cuánto toca y la calificación que busca. Las tendencias muestran la calificación de cada auditoría en el tiempo y qué encabezado necesita más trabajo.',
    steps: [
      { title: 'Escribe una auditoría', description: '<p>Abre <strong>Operación &gt; Auditorías</strong>, la pestaña <strong>Los chequeos</strong>, y toca <strong>Nuevo chequeo</strong>. Ponle el nombre del área. Empieza con una pregunta bajo cada uno de los seis encabezados.</p>' },
      { title: 'Escribe sus preguntas', description: '<p>Cambia las preguntas, agrega más bajo un encabezado o quita alguna. Escríbelas de modo que dos auditores den la misma calificación. Di cada cuánto toca y la calificación que busca, y toca <strong>Guardar el chequeo</strong>.</p>' },
      { title: 'Sigue las calificaciones', description: '<p><strong>Operación &gt; Tendencias {{sixs}}</strong> muestra la última calificación de cada auditoría junto a su meta y las anteriores, y el promedio bajo cada encabezado.</p>' },
      { title: 'Retira una auditoría', description: '<p><strong>Apagarlo</strong> saca de la lista una auditoría que ya no se usa y conserva las ya hechas. <strong>Encenderlo</strong> la regresa.</p>' }
    ]
  },
  'problem-solving': {
    title: 'Trabaja un problema que sigue volviendo',
    overview: 'Un registro de solución de problemas es para un problema que sigue volviendo, o una queja de un cliente o un proveedor: se trabaja hasta su causa y se cierra cuando otra persona dice que el arreglo funcionó.',
    steps: [
      { title: 'Abre uno', description: '<p>Cuando un problema volvió tantas veces como dice tu planta (Configuración de planta, Reglas), el <strong>Abierto contra este problema</strong> de la llamada ofrece <strong>Abrir un registro de solución de problemas</strong>. También puedes abrir uno en <strong>Operación &gt; Solución de problemas</strong> con <strong>Abrir un registro</strong>: elige su tipo, di de qué se trata y de dónde vino. Abierto desde un problema, sus llamadas vienen con él, y las llamadas nuevas de ese problema se le unen.</p>' },
      { title: 'Contenlo y encuentra su causa', description: '<p>En el registro, apunta a un arreglo temporal o una retención como su contención, di qué lo causó y qué se cambió (un ajuste, un chequeo, un documento). Su causa está junto a la causa con que se cerró cada llamada; no cambia ningún arreglo. Cada paso tiene un día según su tipo, y se avisa de un paso pasado de su día.</p>' },
      { title: 'Agrega sus acciones', description: '<p>En <strong>Sus acciones</strong>, agrega lo que hay que hacer, con un responsable y un día. También están en las acciones de cada responsable.</p>' },
      { title: 'Ciérralo', description: '<p>Una vez dicha su causa y hechas sus acciones, alguien que no es su responsable toca <strong>Cerrarlo: el arreglo funcionó</strong>. El registro dice entonces cuántas veces volvió el problema desde entonces. Si vuelve, el registro se abre de nuevo con lo que era. <strong>Imprimir el registro</strong> lo imprime en una página.</p>' },
      { title: 'Fija sus tipos', description: '<p>Quien administra la solución de problemas abre <strong>Tipos</strong> en la página de Solución de problemas: cuántos días tiene cada paso y las preguntas de cada tipo. Un registro toma sus días cuando se abre. Los tipos se agregan y renombran en Configuración de planta, Listas.</p>' }
    ]
  }
};

