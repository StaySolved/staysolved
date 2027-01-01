// server/seeds/helpTranslations/es/qualityMaintenance.js
// seeds/help/qualityMaintenance.js in Spanish, by slug. Draft (beta) like the rest of the Spanish.

module.exports = {
  'quality-holds': {
    title: 'Retener producto',
    overview: 'Cuando un problema pudo haber causado producto malo, la app pregunta qué se retuvo, para que calidad sepa qué revisar y nada sospechoso se embarque por error.',
    steps: [
      { title: 'Reporta el problema como siempre', description: '<p>Repórtalo en la {{line}} desde el tablero. Un problema que tu planta marcó como de calidad abre las preguntas de retención para las personas cuyo rol se encarga de las retenciones.</p>' },
      { title: 'Di si hay producto retenido', description: '<p>Responde <strong>¿El producto está retenido?</strong>. Si no lo está, explica por qué. Si aún no lo sabes, <strong>Omitir por ahora</strong> lo deja para que calidad le dé seguimiento.</p>' },
      { title: 'Di qué se retuvo y dónde', description: '<p>Elige los {{products}} afectados. Indica el <strong>Punto limpio</strong> (el último producto que se sabe que está bien), el <strong>Número de etiqueta de retención</strong>, <strong>Cuánto está retenido (opcional)</strong> y en qué está <strong>Contado en</strong>, y <strong>Dónde está el producto</strong> con su lote. Producto en varios lugares: toca <strong>Agregar otro lugar</strong> para cada uno, con cuánto hay ahí. Luego toca <strong>Guardar la información de retención</strong>. Si se pide el punto limpio y la etiqueta, y si son obligatorios, lo decide tu planta en Configuración de planta, Formularios, Formulario de retención.</p>' },
      { title: 'Míralo en la línea, e imprime el registro', description: '<p>Hasta que su producto tenga disposición, y se revise de nuevo donde se seleccionó o retrabajó, la retención aparece en la tarjeta de su {{line}} en el tablero: qué está retenido, desde el punto limpio, y que se aparte. En el Resumen de calidad, <strong>Abrir el registro</strong> muestra toda la retención en una página, con <strong>Imprimir el registro</strong>.</p>' },
      { title: 'Retén producto sin que se haya reportado un problema', description: '<p>El inventario, el material de un proveedor o una queja de cliente no necesitan un reporte en una {{line}}. Abre <strong>Operación &gt; Resumen de calidad</strong> y toca <strong>Poner una retención</strong>. Di qué se retiene y por qué, de dónde vino, cuánto y dónde está el producto (un lugar o varios, cada uno con su lote), y toca <strong>Poner la retención</strong>. Queda en <strong>Disposición pendiente</strong> como cualquier otra.</p>' }
    ],
    additionalContent: '<p>Arreglar la {{line}} y decidir sobre el producto son dos pasos separados: la retención sigue abierta hasta que calidad registra qué pasó con el producto.</p>'
  },
  'quality-disposition': {
    title: 'Decidir qué pasa con el producto retenido',
    overview: 'El Resumen de calidad muestra cada problema de calidad según lo que le falta, y registra qué se hizo con el producto: desecho, retrabajo, selección, liberación o devolución.',
    steps: [
      { title: 'Ábrelo', description: '<p>Abre <strong>Operación &gt; Resumen de calidad</strong>. <strong>Requiere seguimiento</strong> tiene los problemas que aún no tienen información de retención. <strong>Disposición pendiente</strong> tiene el producto que espera una decisión. Mientras el piso haya llamado a calidad, "Llamadas a calidad" arriba lista cada llamada que espera, con su {{line}}, quién la envió y hace cuánto; toca una para abrir su {{line}} en el tablero.</p>' },
      { title: 'Completa la información de retención', description: '<p>En una tarjeta de <strong>Requiere seguimiento</strong>, toca <strong>Completar</strong> y llena qué se retuvo, la etiqueta y la ubicación.</p>' },
      { title: 'Registra la disposición', description: '<p>En una tarjeta de <strong>Disposición pendiente</strong>, toca <strong>Disposición</strong>. Para cada uno de los {{products}}, elige qué se hizo y la cantidad. Agrega otra línea cuando un lote se dividió, por ejemplo una parte a desecho y otra a retrabajo. Lo que eliges es la lista propia de tu planta: se lleva en Configuración de planta, Listas. Cuando la retención dice cuánto está retenido, el formulario dice cuánto falta, y las disposiciones suman todo.</p>' },
      { title: 'Revisa de nuevo el producto seleccionado o retrabajado', description: '<p>El producto seleccionado o retrabajado aún no está liberado: espera en "Por revisar de nuevo" en el Resumen de calidad. Cuando se revise, di cuánto salió <strong>Bien</strong> (se libera) y cuánto <strong>Siguió mal</strong>, con <strong>Qué pasa con eso</strong>. Los dos suman lo que se seleccionó o retrabajó.</p>' },
      { title: 'Libera bajo una concesión', description: '<p>Una disposición que es una concesión pide <strong>El límite de la concesión</strong> (qué se permite, para quién, cuánto) y, cuando termina, el día. Los dos quedan con la retención.</p>' },
      { title: 'Cierra el problema o déjalo abierto', description: '<p>Si el problema en sí aún no está resuelto, elige <strong>Dejarlo abierto</strong> o <strong>Cerrarlo ahora</strong>. Luego toca <strong>Completar la disposición</strong>.</p>' },
      { title: 'Vigila las tendencias', description: '<p><strong>Operación &gt; Tendencias de calidad</strong> muestra los problemas de calidad en el tiempo, por {{line}} y por {{tooling}}, cuánto tiempo estuvo retenido el producto y qué disposición tuvo.</p>' }
    ]
  },
  'preventive-maintenance': {
    title: 'Hacer el mantenimiento preventivo',
    overview: 'El mantenimiento preventivo se hace como chequeos: cada uno tiene sus tareas y toca según su propio calendario. El Resumen de mantenimiento muestra lo que toca, primero lo de tu rol.',
    steps: [
      { title: 'Mira qué toca', description: '<p>Abre <strong>Operación &gt; Resumen de mantenimiento</strong>. <strong>Por hacer</strong> lista los chequeos de mantenimiento, primero los que tocan, cada uno con el día, la semana o el mes en que toca.</p>' },
      { title: 'Empieza uno', description: '<p>Toca <strong>Empezar</strong>. El chequeo dice qué llevar, y cada tarea muestra sus instrucciones debajo.</p>' },
      { title: 'Haz las tareas', description: '<p>Responde cada tarea al terminarla. Donde una tarea pide una foto, toma o elige una. <strong>Guardar las respuestas</strong> guarda lo que llevas, para que alguien más pueda continuarlo.</p>' },
      { title: 'Termina', description: '<p>Toca <strong>Terminar</strong>. El chequeo ya no toca en ese periodo, y aparece en <strong>Hechos</strong> con tu nombre. Uno que se termina después de su periodo pregunta por qué va tarde.</p>' }
    ]
  },
  'pm-areas': {
    title: 'Planear el mantenimiento preventivo',
    overview: 'Un chequeo de mantenimiento es un equipo o una zona con las tareas que lo mantienen funcionando. Tú decides qué se hace, cada cuánto y qué rol lo hace; la aplicación calcula lo que toca.',
    steps: [
      { title: 'Escribe un chequeo de mantenimiento', description: '<p>Abre <strong>Operación &gt; Resumen de mantenimiento</strong>, la pestaña <strong>Los chequeos</strong>, y toca <strong>Nuevo chequeo</strong>. Ponle nombre, di dónde se hace y de quién es: las personas con ese rol lo ven primero.</p>' },
      { title: 'Agrega sus tareas', description: '<p>Agrega una pregunta por cada tarea: hecha o no (pasa o falla), una lectura con sus límites, una foto como evidencia. Pon las instrucciones en el texto de ayuda de la tarea, y qué llevar (herramientas, piezas) en el chequeo.</p>' },
      { title: 'Di cada cuánto', description: '<p>Cada turno, día, semana o mes, cada tantos de ellos, o cada tantas horas. Las tareas que tocan en tiempos distintos van en chequeos propios: uno para las semanales, otro para las mensuales.</p>' },
      { title: 'Sigue los resultados', description: '<p><strong>Operación &gt; Tendencias de mantenimiento</strong> muestra la parte de <strong>Hechos en su periodo</strong>, los hechos tarde y los no hechos, semana por semana y chequeo por chequeo. Cada chequeo cuenta por los periodos en que tocaba desde que se planeó: un periodo que terminó sin hacerse cuenta como no hecho, aunque nadie haya dicho por qué, y un chequeo planeado hoy nunca cambia las semanas anteriores.</p>' },
      { title: 'Agrega lo que más falla', description: '<p>Cuando una causa raíz se resuelve 3 veces o más en el mismo lugar en 4 semanas, aparece <strong>Tareas de mantenimiento sugeridas</strong> en el Resumen de mantenimiento. Elige un chequeo de mantenimiento, o uno nuevo, y toca <strong>Agregar una tarea</strong>: el chequeo se abre con la tarea agregada para que la cambies y la guardes. <strong>Descartar</strong> hace que no se vuelva a sugerir para esa causa y ese lugar. Cuatro semanas después de agregar una tarea, su fila muestra si la causa regresó menos.</p>' }
    ],
    additionalContent: '<p>El trabajo ya hecho se queda como estaba cuando después se quita una tarea de un chequeo, o se apaga el chequeo.</p>'
  },
  'diagnostic-trees': {
    title: 'Escribir guías de diagnóstico',
    overview: 'Un árbol de diagnóstico es una guía para encontrar fallas, escrita como preguntas y revisiones: cada respuesta lleva al siguiente paso, hasta llegar a una causa raíz. Guarda la forma en que tu mejor técnico razona un problema.',
    steps: [
      { title: 'Crea un árbol', description: '<p>Abre <strong>Configuración &gt; Árboles de diagnóstico</strong> y toca <strong>Crear árbol</strong>. Ponle el nombre del síntoma, agrega las palabras que la gente usaría para describirlo y relaciónalo con las {{lines}} donde aplica.</p>' },
      { title: 'Agrega la primera pregunta', description: '<p>Agrega el nodo raíz. Un nodo es una pregunta, una revisión, una acción, una información o una causa raíz.</p>' },
      { title: 'Agrega las ramas', description: '<p>Dale a una pregunta o a una revisión sus opciones, y apunta cada opción al nodo que sigue. Continúa hasta que cada camino termine en una causa raíz.</p>' },
      { title: 'Lee un árbol', description: '<p>Quien puede ver los árboles elige uno en la lista de la izquierda para ver sus pasos.</p>' },
      { title: 'Recorre un árbol en un problema', description: '<p>Mientras trabajas en un problema, ábrelo en la ventana de la {{line}} y toca <strong>Diagnosticar</strong>. Se ofrecen los árboles que aplican: uno hecho para ese problema, uno ligado a la {{line}}, o uno con una palabra clave en el nombre del problema. Responde cada paso. Lo que se preguntó y se respondió queda guardado con el problema, y sus notas dicen dónde terminó el recorrido.</p>' },
      { title: 'Empieza con lo que ya se arregló', description: '<p>En <strong>Configuración &gt; Árboles de diagnóstico</strong>, elige un problema y toca <strong>Borrador con soluciones pasadas</strong>. La aplicación hace un borrador de árbol con las causas registradas, la más frecuente primero, cada una con lo que se hizo. Necesita al menos tres soluciones registradas. Léelo, cámbialo y toca <strong>Marcar como listo</strong>: un borrador no se ofrece en un problema antes de eso.</p>' }
    ],
    additionalContent: '<p>Cuando {{ai}} está activo, usa el árbol cuyas palabras clave coinciden con lo que la persona pregunta.</p>'
  },
  'plc-monitoring': {
    title: 'Mostrar señales del PLC en una {{line}}',
    overview: 'El monitoreo de PLC muestra valores en vivo de un PLC junto a una {{line}}: un interruptor de puerta, una temperatura, un contador. Un programa pequeño, el gateway, los lee en la red de la planta por OPC UA y los envía a la app.',
    steps: [
      { title: 'Agrega un gateway', description: '<p>Abre <strong>Configuración &gt; Configuración de PLC</strong>, ve a <strong>Gateways</strong> y toca <strong>Agregar gateway</strong>. Ponle un nombre y la dirección OPC UA del PLC.</p>' },
      { title: 'Dale su token al programa del gateway', description: '<p>Toca <strong>Generar token</strong> y copia el <strong>ID del gateway</strong> y el <strong>Token de autenticación</strong> en los ajustes del programa del gateway. El token se muestra una sola vez.</p>' },
      { title: 'Agrega las señales', description: '<p>En <strong>Señales</strong>, toca <strong>Agregar señal</strong>. Indica el ID del nodo OPC UA, un nombre que la gente reconozca, el tipo de dato y la unidad. Activa <strong>Guardar historial</strong> para conservar sus valores.</p>' },
      { title: 'Asígnalas a las {{lines}}', description: '<p>Asigna cada señal a las {{lines}} a las que pertenece. La gente la ve entonces en <strong>Señales del PLC</strong>, en la tarjeta de esa {{line}} en el tablero.</p>' },
      { title: 'Abre una llamada cuando una señal sale de sus límites', description: '<p>En los ajustes de una señal, activa <strong>Tiene límites</strong> y da el <strong>Límite bajo</strong> y el <strong>Límite alto</strong> (para una señal de sí o no, el valor que está fuera). Di cuántos minutos fuera antes de abrir una llamada, y por qué es la llamada: uno de tus problemas, o en palabras. Se abre una llamada en la primera {{line}} de la señal una vez por cada vez que sale; si ya hay una llamada abierta de ese problema ahí, se agrega a ella.</p>' }
    ],
    additionalContent: '<p>Un gateway puesto como inactivo se queda en la lista, y su programa es rechazado hasta que se active de nuevo. La instalación del programa del gateway se explica en la carpeta <code>gateway-service</code> del código.</p>'
  },
  'purchase-requests': {
    title: 'Pide partes o un servicio, y cómpralos',
    overview: 'Una solicitud de compra dice qué se necesita y por qué, para que quien compra lo pida y quien espera sepa cómo va. Pueden ser varias cosas por comprar o un servicio, con un precio donde se sabe.',
    steps: [
      { title: 'Pídelo en una espera', description: '<p>Mientras un problema espera partes, toca <strong>Pedirlo</strong> en la espera. Lo que dijo la espera es el primer artículo; agrega los demás, cuántos y un precio por unidad si lo sabes. La espera dice entonces cómo va la solicitud, y una vez pedida, la tarjeta de la {{line}} dice cuándo llega.</p>' },
      { title: 'Pide algo por su cuenta', description: '<p>Abre <strong>Operación &gt; Solicitudes de compra</strong> y toca <strong>Pedir algo</strong>: cosas por comprar, o <strong>Un servicio</strong> como un rebobinado o la visita de un contratista, con el día en que vuelve. Di por qué y para cuándo.</p>' },
      { title: 'Ya se compró para una línea parada', description: '<p>Cuando la {{line}} está parada y la parte se compró para hacerla andar, marca <strong>Ya se compró para una línea parada: aprobarla después</strong>. Se dice en el momento y se aprueba después.</p>' },
      { title: 'Aprueba o rechaza', description: '<p>Donde tu planta pide aprobación (Configuración de planta, Reglas), una solicitud espera en <strong>Por aprobar</strong>. Toca <strong>Aprobar</strong>, o <strong>Rechazar</strong> y di por qué: a quien la pidió se le avisa, y la espera en que se pidió sigue abierta. Nadie aprueba la suya.</p>' },
      { title: 'Pídela y di que llegó', description: '<p>Quien compra ve <strong>Por pedir</strong>. Toca <strong>Pedirla</strong> y da el proveedor, el número de pedido y el día en que llega. Cuando llegue, toca <strong>Ya llegó</strong> y di dónde se puso: a quien la pidió se le avisa, y aparece en la línea de tiempo de la {{line}}.</p>' },
      { title: 'Cancélala', description: '<p>Antes de pedirse, quien la pidió o quien compra puede tocar <strong>Cancelarla</strong>.</p>' }
    ],
    additionalContent: '<p>Las unidades y el para cuándo son listas propias de tu planta (Configuración de planta, Listas). La aplicación no lleva inventario ni está unida a un sistema contable: el número de pedido lo escribe quien pide.</p>'
  }
};
