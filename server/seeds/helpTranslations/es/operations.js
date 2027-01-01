// server/seeds/helpTranslations/es/operations.js
// seeds/help/operations.js in Spanish, by slug. Draft (beta) like the rest of the Spanish.

module.exports = {
  'fix-a-problem': {
    title: 'Atender y resolver un problema',
    overview: 'Quien resuelve un problema lo toma, anota lo que encuentra y lo cierra con la causa raíz y lo que lo resolvió. Ese registro es lo que hace útiles los análisis, y a {{ai}}.',
    steps: [
      { title: 'Di que lo viste', description: '<p>Cuando aún no puedes empezar, toca <strong>Visto, voy</strong> en la llamada. Sigue en rojo, la tarjeta y el tablero dicen quién va en camino, y quien la envió sabe que alguien la vio.</p>' },
      { title: 'Avisa que lo atiendes', description: '<p>Abre la {{line}} en el tablero, busca el problema en <strong>Problemas activos</strong> y toca <strong>Me encargo</strong>. La {{line}} se pone ámbar, y todos ven que alguien está trabajando en él.</p>' },
      { title: 'Agrega notas de trabajo', description: '<p>En <strong>Notas de trabajo</strong>, escribe lo que revisas y lo que encuentras sobre la marcha, con una foto si ayuda. Las notas son lo que lee la siguiente persona cuando el mismo problema regresa.</p>' },
      { title: 'Pásalo, o déjalo', description: '<p>Cuando te llaman a otra parte, toca <strong>Más</strong>, luego <strong>Lo dejo</strong>. Elige a quién le pasas el trabajo, o a nadie, y di cómo va. Si lo pasas, es de esa persona y sigue en ámbar. Si no queda nadie en él, vuelve a rojo y espera a la siguiente persona; se conserva la hora en que empezó el trabajo.</p>' },
      { title: 'Di cuándo trabaja de nuevo', description: '<p>Donde la llamada dice que la {{line}} está parada, toca <strong>Más</strong>, luego <strong>Trabaja mal</strong> o <strong>Trabaja de nuevo</strong> cuando eso cambie, aunque el arreglo no haya terminado. El tablero sigue lo último que se dijo.</p>' },
      { title: 'Mira qué funcionó antes', description: '<p>Cuando este problema ya se resolvió antes en esta {{line}}, una línea <strong>Visto antes</strong> muestra cuántas veces y la causa habitual. Debajo está una solución que funcionó, la que mantuvo el problema lejos, con la causa para la que fue dicha primero: esa causa no siempre es la habitual, y no es una suposición de lo que falla hoy. Encuentra primero la causa de hoy, y usa la solución si es la misma. Se dice que una solución funcionó cuando se hizo al menos dos veces y funcionó la mayoría de ellas, cada vez durante los días de la planta (7 al empezar) sin que el problema volviera; una que funcionó la única vez que se probó se muestra como demasiado pronto para decirlo. Cuando la solución más frecuente volvía a fallar, lo dice. <strong>Usar esta solución</strong> llena la solución que funcionó. Debajo, <strong>Abierto contra este problema</strong> lista lo que ya está en marcha para él en esta {{line}}: una reparación temporal aún puesta, una acción, una tarea de PM sugerida, cada una con su responsable, o nadie.</p>' },
      { title: 'Resuélvelo', description: '<p>Toca <strong>Resolver</strong>. Elige la <strong>Causa raíz</strong> y las <strong>Acciones tomadas</strong>, escribe en <strong>Detalles específicos</strong> qué hiciste y por qué falló, y toca <strong>Resolver el problema</strong>. Un problema es de la {{line}} donde se reportó. Si vino de otro lado, dilo en <strong>De qué es</strong>: una de sus {{stations}}, lo que estaba corriendo, el material, u otra cosa de la planta. Lo que estaba corriendo aparece para elegir; nunca se le echa la culpa por sí solo.</p>' },
      { title: 'Di quién más lo arregló', description: '<p>La solución queda registrada a tu nombre. Cuando alguien lo arregló contigo, elígelo en <strong>Quién más lo arregló (opcional)</strong> en el mismo formulario: un compañero, o un contratista o una empresa externa que tu planta tiene en registro sin inicio de sesión. Quedan nombrados en la solución junto a ti.</p>' },
      { title: 'Corrige una solución que se registró mal', description: '<p>Abre el problema en el <strong>Historial</strong> y toca <strong>Corregir la solución</strong>. Cambia la causa, las acciones o los detalles, di por qué, y toca <strong>Guardar la corrección</strong>. Pueden hacerlo quienes lo resolvieron, y también quien tiene permiso para administrar {{lines}}. La versión anterior se queda debajo de la solución, y la hora en que se resolvió no cambia. Para agregar algo que se supo después (una refacción que se pidió, lo que se vio en el siguiente turno) sin cambiar la solución, escríbelo en las notas de trabajo del problema en el <strong>Historial</strong>.</p>' },
      { title: 'Cuando aún no se sabe la causa', description: '<p>Elige "Aún no se sabe" como causa raíz y di qué se hizo. Análisis de problemas cuenta estas reparaciones aparte de las causas, para que no llenen la gráfica. Cuando se encuentre la causa, corrige la reparación y nómbrala.</p>' }
    ],
    additionalContent: '<p>Elige la causa que explica por qué falló, no el síntoma. Un problema resuelto pasa al <strong>Historial</strong> de la misma {{line}}.</p>'
  },
  'monitor-or-defer-a-fix': {
    title: 'Cuando hay que vigilar una solución, o tiene que esperar',
    overview: 'No todos los problemas se cierran en una visita. El monitoreo deja abierto un problema mientras compruebas que la solución aguanta. Una acción a largo plazo aparta un problema que necesita refacciones o un trabajo planeado, con un motivo y una fecha meta.',
    steps: [
      { title: 'Aplica una solución y vigílala', description: '<p>En el problema, toca <strong>Solución aplicada, monitorear</strong>. Describe la solución, elige cuándo esperas saber si funcionó y toca <strong>Iniciar el monitoreo</strong>.</p>' },
      { title: 'Di si aguantó', description: '<p>Cuando pase el tiempo, toca <strong>Solución confirmada</strong>, o <strong>La solución no funcionó</strong> y explica por qué. Un problema cuya solución no funcionó sigue abierto para el siguiente intento.</p>' },
      { title: 'Di cuando el trabajo espera', description: '<p>Cuando el trabajo se detiene hasta que llegue algo (refacciones, que el horno se enfríe, que liberen la {{line}}, un técnico de servicio), toca <strong>Esperar algo</strong> en el problema, elige qué está <strong>Esperando</strong>, di qué exactamente si quieres, y cuándo se prevé si lo sabes, y toca <strong>Empezar a esperar</strong>. La {{line}} sigue en ámbar y dice qué espera, y cuándo va atrasada. Toca <strong>La espera terminó</strong> para continuar. Análisis de problemas muestra entonces cuánto del tiempo de reparación fue espera. Los tipos de espera son una lista de la planta, en <strong>Configuración de la planta &gt; Listas</strong>.</p>' },
      { title: 'Difiere lo que no se puede resolver ahora', description: '<p>Toca <strong>Diferir a largo plazo</strong>. Elige el <strong>Motivo</strong>, describe la <strong>Acción planeada</strong>, pon la <strong>Fecha meta</strong> y toca <strong>Diferir el problema</strong>. La {{line}} se muestra en azul. La acción planeada es tuya: está en tu lista en <strong>Operación &gt; Acciones</strong>, donde se mueve su fecha, y se muestra atrasada cuando la fecha ya pasó. <strong>De qué es</strong> se pregunta aquí también, cuando el problema no vino de la {{line}}.</p>' },
      { title: 'Retómalo', description: '<p>Cuando lleguen las refacciones o el trabajo esté planeado, toca <strong>Reanudar el trabajo</strong>, o <strong>Resolver directamente</strong> si el trabajo ya está hecho.</p>' },
      { title: 'Volvió a pasar', description: '<p>Si alguien reporta el mismo problema mientras está diferido, el problema se reabre y el reporte queda registrado en él. <strong>Reabrir</strong>, en un problema diferido, lo regresa a abierto antes de que alguien lo tome. Un problema resuelto se queda resuelto: cuando regresa, repórtalo de nuevo y cuenta como repetición.</p>' },
      { title: 'Di cuando una solución es solo temporal', description: '<p>Cuando resuelvas un problema con una solución que no va a durar, marca <strong>Es una solución temporal</strong> y escribe qué necesita la solución definitiva. Aparece entonces en la {{line}} en el tablero, al inicio de cada Reporte de turno y en el <strong>Historial</strong>, hasta que alguien toque <strong>Marcar como definitiva</strong>. La siguiente vez que se resuelva el mismo problema en esa {{line}}, el formulario ofrece <strong>Esta solución la hace definitiva</strong>.</p>' }
    ]
  },
  checks: {
    title: 'Hacer un chequeo',
    overview: 'Un chequeo es un conjunto de preguntas propias de tu planta, hecho en un lugar: un chequeo de inicio de turno en una {{line}}, una auditoría de un área, una lectura que se toma cada día. Lo que se respondió se guarda, con quién lo respondió.',
    steps: [
      { title: 'Empieza uno', description: '<p>Abre <strong>Operación &gt; Chequeos</strong>. <strong>Por hacer</strong> lista los chequeos con su tipo y su lugar, primero los que tocan. Toca <strong>Empezar</strong>. Un chequeo abierto dice desde cuándo, y qué lo pidió cuando algo lo pidió (un cambio, el inicio de una corrida, el inicio del trabajo en un problema, un arreglo): toca <strong>Continuar</strong> para seguir con él.</p>' },
      { title: 'Respóndelo', description: '<p>Responde las preguntas. Una lectura muestra sus límites, y de quién son cuando sigue al producto que está corriendo. Una muestra tiene una casilla por pieza. Una lectura fuera de su límite lo dice; una dentro pero cerca dice que ajustes. Mide otra vez después de ajustar y escribe la nueva lectura: la anterior queda debajo. Toca <strong>Guardar las respuestas</strong> para guardar lo que llevas y volver después: el chequeo queda abierto para la siguiente persona, y cada respuesta conserva quién la dio.</p>' },
      { title: 'Termínalo', description: '<p>Toca <strong>Terminar</strong>. Cada pregunta marcada con * necesita respuesta antes. Donde el chequeo lo pide, alguien que no lo respondió toca <strong>Confirmar como segunda persona</strong> antes de poder terminarlo. Un chequeo que se termina después de que pasó su día, turno o semana pregunta por qué va tarde.</p>' },
      { title: 'Di por qué no se hizo uno', description: '<p>Un chequeo que nadie hizo en su último periodo dice que no se hizo, con ese periodo. Escribe por qué y toca <strong>Guardar el motivo</strong>. Queda en <strong>Hechos</strong> como no hecho, con el motivo.</p>' },
      { title: 'Lee lo que se hizo', description: '<p><strong>Hechos</strong> lista los chequeos terminados, con quién y cuándo, y cuántas respuestas fallaron. Toca <strong>Leer</strong> para ver las respuestas.</p>' },
      { title: 'Escribe los chequeos', description: '<p>Quien administra chequeos tiene una tercera pestaña, <strong>Los chequeos</strong>. Toca <strong>Nuevo chequeo</strong>: ponle nombre, elige su tipo y dónde se hace, agrega sus preguntas, di cada cuánto toca (cada turno, día, semana o mes, cada tantas horas, solo cuando alguien lo empieza, o cuando pasa algo: empieza un cambio o una corrida, empieza el trabajo en un problema, se arregla un problema) si una segunda persona lo confirma, y qué hace una respuesta que falla cuando el chequeo se termina: nada más, una acción para quien lo termina, una llamada en su {{line}}, o una retención de lo que corre (dice desde el último chequeo bueno). Un chequeo apagado ya no se ofrece; los que ya se hicieron se quedan.</p>' },
      { title: 'Escribe un chequeo de inspección', description: '<p>En un chequeo de tipo inspección, una lectura puede tener además un límite de aviso dentro de su límite y un número de piezas a medir cada vez. En <strong>De quién son sus límites</strong>, elige un límite que tengan tus productos (un peso, un largo): el chequeo toma ese límite del producto que está corriendo, así un solo chequeo sirve para todos. Los límites de un producto se escriben en el producto, en <strong>Límites</strong>.</p>' },
      { title: 'Sin red', description: '<p>Si no se puede llegar al servidor cuando tocas <strong>Guardar las respuestas</strong> o <strong>Terminar</strong>, las respuestas se guardan en el dispositivo y la página dice "sin enviar" arriba. Se envían solas cuando el servidor responde.</p>' },
      { title: 'Calibra un instrumento, y nómbralo en un chequeo', description: '<p>Un instrumento es cualquier cosa de tu árbol con un chequeo del tipo Calibración: su frecuencia dice cuándo toca. En otro chequeo, elígelo en <strong>Instrumento usado</strong>. Donde su calibración está vencida, el chequeo lo dice, y guarda que lo estaba.</p>' },
      { title: 'Corrige una respuesta equivocada', description: '<p>En un chequeo terminado, en <strong>Hechos</strong>, ábrelo y toca <strong>Corregir una respuesta</strong>. Elígela en <strong>Qué respuesta</strong>, da la correcta, di <strong>Por qué se corrige</strong> y toca <strong>Guardar la corrección</strong>. La respuesta que reemplazó queda en el chequeo, bajo sus respuestas, con quién la corrigió y cuándo. Quien hizo el chequeo, o quien administra chequeos, lo corrige.</p>' },
      { title: 'Una primera pieza', description: '<p>Un chequeo escrito como primera pieza solo lo termina quien tu planta deja aceptarla; cualquier otra persona puede responderlo. Pedida por un cambio, una primera pieza que falla se pide de nuevo al momento, así el cambio se completa solo cuando pasa una primera pieza, o se abandona.</p>' }
    ]
  },
  'waiting-for-me': {
    title: 'Ver lo que te espera',
    overview: 'Una sola página con lo que te toca hacer, de lo que tu planta tenga activado: llamadas que te piden, tus acciones, chequeos que tocan a tu rol.',
    steps: [
      { title: 'Ábrela', description: '<p>Abre el menú bajo tu nombre y toca <strong>Me espera</strong>. El menú cuenta lo que hay.</p>' },
      { title: 'Lee las partes', description: '<p>Llamadas que te piden a ti o a tu oficio y que nadie ha empezado, y las llamadas en las que estás. Acciones que te escalaron, y las tuyas, primero las que van tarde. Chequeos que tocan a tu rol, y los que empezaste. Si respondes las retenciones de calidad, los problemas que esperan esa información. Una parte sin nada no se muestra.</p>' },
      { title: 'Ve y hazlo', description: '<p>Cada parte tiene un enlace a la página donde se hace ese trabajo: el tablero, las acciones, los chequeos.</p>' }
    ]
  },
  'what-i-was-told': {
    title: 'Leer lo que te avisaron',
    overview: 'Tu planta decide quién se entera de qué: una llamada en tus lugares de trabajo, producto retenido, una acción que te escalaron. Lo que te avisaron queda en un solo lugar.',
    steps: [
      { title: 'Ábrelo', description: '<p>Abre el menú bajo tu nombre y toca <strong>Lo que me avisaron</strong>. El menú cuenta los que no has leído. El más nuevo va primero; toca uno para ir a donde pasó.</p>' },
      { title: 'Di cómo te avisan', description: '<p>En <strong>Cómo me avisan</strong>, apaga o enciende <strong>En la aplicación</strong> o <strong>Por correo</strong>. El correo solo sale donde tu planta lo configuró y entras con una dirección.</p>' }
    ]
  },
  'on-call': {
    title: 'Ver o decir quién está de guardia',
    overview: 'En cada oficio, una persona puede estar de guardia durante la semana. Todos pueden ver quién es, y una regla de tu planta puede avisar a quien esté de guardia.',
    steps: [
      { title: 'Mira quién está de guardia', description: '<p>Abre <strong>Operación &gt; De guardia</strong>. Cada oficio muestra quién está de guardia esta semana y la próxima.</p>' },
      { title: 'Di quién es', description: '<p>Un supervisor elige a la persona para cada oficio y semana; las personas de ese oficio van primero en la lista. Elige <strong>Nadie</strong> para quitarla. Se define para esta semana y la siguiente.</p>' }
    ]
  },
  actions: {
    title: 'Llevar la cuenta de lo que hay que hacer',
    overview: 'Una acción es algo por hacer, con un dueño y un día para el que debe estar. Puede ser sobre un problema o una {{line}}, o ir sola, como un punto de la junta de la mañana. La página muestra lo tuyo, lo atrasado y lo que se subió.',
    steps: [
      { title: 'Agrega una', description: '<p>Abre <strong>Operación &gt; Acciones</strong>. Di qué hay que hacer y para cuándo: un día, o una ocasión en palabras como "el próximo paro". Toca <strong>Agregar acción</strong>. Es tuya. Quien administra acciones puede elegir de quién es.</p>' },
      { title: 'Mira lo tuyo y lo atrasado', description: '<p><strong>Mías</strong> lista tus acciones abiertas, la del día más cercano primero. <strong>Atrasadas</strong> lista las acciones abiertas cuyo día ya pasó: las tuyas, o las de toda la planta si tu rol las ve. Una ocasión nunca está atrasada.</p>' },
      { title: 'Trabaja una', description: '<p>Toca una acción para abrirla. <strong>Agregar una nota</strong> dice cómo va. <strong>Hecha</strong> la cierra. <strong>Cambiar la fecha</strong> la mueve: el primer día que se dijo se conserva al lado, con cuántas veces se ha movido.</p>' },
      { title: 'Ponla en pausa, o súbela', description: '<p><strong>Ponerla en pausa</strong> cuando por ahora no puede pasar nada: di por qué y el día para revisarla de nuevo. Una acción en pausa no está atrasada. <strong>Subirla</strong> la manda a una persona que puede decidir; la acción dice entonces si ya la abrió.</p>' },
      { title: 'Cierra una que no se hará', description: '<p><strong>Descartarla</strong>, con el motivo. Las acciones descartadas y hechas están en <strong>Cerradas</strong>, y se pueden reabrir.</p>' }
    ]
  },
  timeline: {
    title: 'Ver lo que pasó en una {{line}}',
    overview: 'La línea de tiempo muestra en orden todo lo registrado en una {{line}}: problemas reportados y resueltos, notas de trabajo, cambios, ajustes modificados y retenciones de calidad.',
    steps: [
      { title: 'Ábrela', description: '<p>Abre la línea de tiempo desde el menú <strong>Operación</strong> y elige una {{line}}. Las flechas pasan a la {{line}} anterior y a la siguiente.</p>' },
      { title: 'Elige las fechas', description: '<p>Pon la <strong>Fecha de inicio</strong> y la <strong>Fecha de fin</strong>. <strong>Más filtros</strong> reduce la lista a un turno o a una palabra que busques.</p>' },
      { title: 'Muestra un tipo de evento', description: '<p>Los botones <strong>Problemas</strong>, <strong>Cambios</strong>, <strong>Parámetros</strong>, <strong>Calidad</strong>, <strong>Notas de trabajo</strong> y <strong>Notas</strong> muestran u ocultan cada tipo de evento.</p>' },
      { title: 'Agrega una nota sin un problema detrás', description: '<p>Para algo que vale saber y no es un problema (la visita de un contratista, un ajuste cambiado a mano), abre la {{line}} en el tablero y toca <strong>Agregar una nota a esta {{line}}</strong>, escríbela y toca <strong>Agregar la nota</strong>. Aparece aquí, con quién la escribió y cuándo.</p>' },
      { title: 'Abre un evento', description: '<p>Toca un evento para ver dónde y cuándo pasó, quién lo resolvió, la causa raíz y las acciones tomadas.</p>' },
      { title: 'Guarda una vista', description: '<p>La página abre como la dejaste. Toca <strong>Guardar esta vista</strong> y ponle nombre para volver después a los mismos filtros: queda en <strong>Mis vistas</strong>.</p>' }
    ]
  },
  'shift-report': {
    title: 'Empezar y terminar un turno con el Reporte de turno',
    overview: 'El Reporte de turno muestra lo que pasó en un turno: los problemas, qué los resolvió y qué sigue abierto. El turno que sale deja ahí una nota de entrega para el siguiente.',
    steps: [
      { title: 'Elige el turno', description: '<p>Abre <strong>Operación &gt; Reporte de turno</strong>. En <strong>Filtros del reporte</strong>, elige el <strong>Turno</strong> y la fecha. Abre en el turno que está en curso.</p>' },
      { title: 'Lee lo que está pendiente', description: '<p>Al inicio de un turno, el reporte también muestra el mantenimiento preventivo vencido o que toca hoy, los cambios programados para hoy y el producto retenido, según los módulos que usa tu planta, y las soluciones temporales que siguen puestas.</p>' },
      { title: 'Repasa los problemas', description: '<p><strong>Resumen</strong> cuenta los problemas: total, resueltos, abiertos y en proceso. <strong>Lista de problemas</strong> muestra cada uno con su causa raíz, las acciones tomadas y quién lo reportó y lo resolvió.</p>' },
      { title: 'Marca quién está ausente', description: '<p>Con un turno de una fecha a la vista, <strong>Quién está ausente</strong> nombra a las personas marcadas como ausentes en él. Un supervisor toca <strong>Marcar quién está ausente</strong> para ver a las personas que tocaban en el turno (las de su cuadrilla, y las personas de ese turno) y marca a una persona: por todo el turno, o con una hora en <strong>Desde</strong> por el resto. Desmarca para quitarlo.</p><p>Es una marca y nada más: no se pide motivo, se queda con el reporte de este turno, y nada suma las ausencias de una persona. Una persona marcada como ausente no está para la aplicación: lo que le llegaría va a su suplente.</p>' },
      { title: 'Deja una nota de entrega', description: '<p>Antes de irte, escribe lo que el siguiente turno necesita saber en el cuadro <strong>Para toda la planta</strong> y toca <strong>Guardar nota</strong>. Para un área, {{line}} u oficio, elígelo en <strong>Agregar una nota para...</strong> y escribe esa también. El siguiente turno las ve al inicio de su reporte, primero sus áreas, {{lines}} y oficios. Una nota que cambias conserva la versión anterior.</p>' },
      { title: 'Di que la leíste', description: '<p>Cuando hayas leído una nota, toca <strong>Entendido</strong>. La nota dice entonces quién la leyó, así quien la escribió sabe que llegó al turno. Una nota que cambia después de que la leíste vuelve a pedirlo.</p>' },
      { title: 'Imprímelo', description: '<p><strong>Imprimir este reporte</strong> da una copia en papel para la junta de turno.</p>' },
      { title: 'Guarda una vista', description: '<p>La página abre como la dejaste. Toca <strong>Guardar esta vista</strong> y ponle nombre para volver después a los mismos filtros: queda en <strong>Mis vistas</strong>.</p>' }
    ]
  },
  'plant-numbers': {
    title: 'Ver los números de la planta contra sus metas',
    overview: 'Una sola página con los números que la aplicación ya cuenta: cuántos problemas se reportan, qué tan rápido se responde y se arregla, si los arreglos aguantan, qué está abierto ahora. Cada uno puede tener una meta que define tu planta.',
    steps: [
      { title: 'Ábrela', description: '<p>Abre <strong>Operación &gt; Los números de la planta</strong>. Cada tarjeta es un número, en el periodo elegido, con lo que fue el periodo anterior. Las tarjetas que dicen <strong>Ahora mismo</strong> cuentan lo que hay en este momento.</p>' },
      { title: 'Elige el periodo', description: '<p>En <strong>Periodo</strong>, elige los últimos 7, 28 o 90 días. La página abre como la dejaste, y <strong>Guardar esta vista</strong> conserva una con nombre.</p>' },
      { title: 'Define las metas', description: '<p>Quien administra la configuración de la planta toca <strong>Definir las metas</strong>, escribe una meta en cualquier tarjeta y toca <strong>Guardar las metas</strong>. La tarjeta dice entonces <strong>En meta</strong> o <strong>Fuera de meta</strong>. Vacía una casilla para quitar una meta.</p>' }
    ],
    additionalContent: '<p>Los tiempos aquí los registran las personas mientras trabajan un problema, así que son tiempos de respuesta y de arreglo, no paros medidos. Cada número es el que muestra su propia página: Análisis de problemas, Tendencias de mantenimiento, los tiempos de cambio.</p><p><strong>Arreglos que aguantaron, de los que ya se pueden juzgar</strong> deja fuera los arreglos de los últimos días de la planta (7 al empezar, en <strong>Reglas</strong> de la configuración de la planta), porque su problema todavía puede volver. En los últimos 7 días es común que no haya nada que mostrar todavía.</p>'
  },
  'line-year': {
    title: 'Ver doce meses de un lugar',
    overview: 'Doce meses de un solo lugar en una página: cuántos problemas, cuántas horas se fueron en arreglarlos, retenciones, cambios y chequeos, mes por mes, con el año sumado.',
    steps: [
      { title: 'Elige el lugar', description: '<p>Abre <strong>Operación &gt; Doce meses: {{line}}</strong> y elige. La página abre en el que la dejaste, o en el primero la primera vez.</p>' },
      { title: 'Lee los meses', description: '<p>Cada fila es un mes, el más antiguo primero y este mes al final. <strong>Horas de arreglo</strong> es el tiempo que las personas registraron en cada arreglo de ese mes, sumado; las medianas a su lado son el arreglo típico y la respuesta típica. La última fila suma los doce meses; una mediana no tiene total.</p>' }
    ],
    additionalContent: '<p>Los tiempos los registran las personas mientras trabajan cada problema. Son tiempo de respuesta y tiempo de arreglo, no paros medidos.</p>'
  },
  'find-where-problems-come-from': {
    title: 'Encontrar de dónde vienen los problemas',
    overview: 'El análisis de problemas muestra qué problemas y causas raíz pasan más, en qué {{lines}} y {{stations}}, en qué turnos y a qué horas, y qué tan rápido se atienden y se resuelven.',
    steps: [
      { title: 'Elige el periodo', description: '<p>Abre <strong>Operación &gt; Análisis de problemas</strong> y elige las fechas, una {{line}}, una {{station}} o un turno.</p>' },
      { title: 'Guarda una vista', description: '<p>La página abre como la dejaste. Toca <strong>Guardar esta vista</strong> y ponle nombre para volver después a las mismas fechas, lugar y turno: queda en <strong>Mis vistas</strong>. <strong>Quitar esta vista</strong> quita la vista en la que estás. Quien administra los roles también puede tocar <strong>Abrirla así para un rol</strong>, para que un supervisor empiece en su propio turno.</p>' },
      { title: 'Haz que te envíen una vista', description: '<p>En una de tus vistas guardadas, elige <strong>Enviármela todos los días</strong> o un día de la semana, y la hora. A esa hora llega en <strong>Lo que me avisaron</strong>, y por correo donde tu planta tiene correo configurado, con un enlace a la vista. Desde <strong>Los números de la planta</strong> llegan con ella los números.</p>' },
      { title: 'Empieza por lo que más pasa', description: '<p>En <strong>De dónde vienen los problemas</strong>, las barras más altas son los pocos problemas que explican la mayoría. Cambia entre <strong>Problema</strong> y <strong>Causa raíz</strong>.</p>' },
      { title: 'Mira si las soluciones aguantan', description: '<p>Con <strong>Causa raíz</strong> elegida, <strong>¿Aguantó?</strong> muestra cada causa con cuántas de sus soluciones tuvieron el mismo problema de regreso, ahí mismo, dentro de los días de la planta (7 al empezar), resuelto otra vez con la misma causa (un regreso con otra causa no cuenta contra la solución). Una solución más reciente todavía puede fallar: se muestra como muy reciente para saberlo, nunca como una que aguantó. Arriba de las causas está el porcentaje que aguantó de todas las soluciones con días suficientes, contado como en <strong>Los números de la planta</strong>. Una causa que se resuelve seguido y sigue regresando necesita otra solución, no una más rápida.</p>' },
      { title: 'Compara turnos y horarios', description: '<p><strong>Tiempos medianos por turno</strong> muestra dónde tarda la ayuda. <strong>Problemas por día de la semana y hora</strong> muestra cuándo se juntan los problemas, y <strong>Problemas por semana</strong> si las cosas van mejorando.</p>' },
      { title: 'Ve a los problemas detrás de un número', description: '<p>Haz clic en una barra para ver los problemas y las soluciones que hay detrás. <strong>Descargar CSV</strong> los guarda en un archivo para una hoja de cálculo.</p>' },
      { title: 'Mira las corridas de prueba por separado', description: '<p>Los problemas reportados durante una corrida de prueba no están en estos números. Cuando el periodo tiene algunos, una línea bajo los totales dice cuántos, y <strong>Verlos</strong> muestra solo esos. <strong>Volver a los números de todos los días</strong> regresa.</p>' },
      { title: 'Mira lo que solo una persona sabe resolver', description: '<p>Si tu rol puede verlo, <strong>Quién sabe resolver qué</strong> muestra cada problema resuelto 3 veces o más en el periodo, con quienes lo resolvieron. Las filas marcadas <strong>Una sola persona</strong> son las que hay que cubrir: abre una para leer cómo se hizo la solución. Nombra personas, así que un administrador se la da a un rol con su propio permiso, el de ver quién sabe resolver qué.</p><p>Debajo, <strong>Tiempo para resolver por oficio</strong> suma el tiempo para resolver de las soluciones que hizo o en las que ayudó la gente de cada oficio, para cada oficio de 3 personas o más. Nunca se muestra por persona.</p>' }
    ],
    additionalContent: '<p>Los tiempos salen de lo que la gente registra en la app (reportado, iniciado, resuelto), no de las {{lines}}. <strong>Reportados otra vez sin resolver</strong> cuenta los que alguien reportó por segunda vez antes de resolverse. Si una solución aguantó lo dice <strong>¿Aguantó?</strong>, con Causa raíz elegida: el mismo problema de vuelta en la misma {{line}} dentro de los días de la planta, resuelto otra vez con la misma causa. Cuando el trabajo en los problemas esperó, <strong>Tiempo de espera</strong> muestra cuánto del tiempo de reparación fue espera, por {{line}}, por problema y por lo que se esperó; el tiempo de reparación sigue siendo el tiempo completo.</p>'
  },
  'what-a-line-is-making': {
    title: 'Decir qué está haciendo una {{line}}',
    overview: 'Una corrida dice qué está haciendo una {{line}} y desde cuándo: uno de los {{products}}, varios a la vez, o solo un número, como un trabajo, un lote o una orden. El tablero lo muestra en la tarjeta, y cada problema reportado mientras tanto lo recuerda. Una {{line}} no necesita una corrida, y nada espera por una.',
    steps: [
      { title: 'Inicia una corrida', description: '<p>Abre la {{line}} desde el tablero. Arriba en su ventana, toca <strong>Iniciar una corrida</strong>. Marca lo que hace, escribe un número, o las dos cosas, y toca <strong>Iniciar ahora</strong>. La tarjeta en el tablero dice ahora qué está haciendo la {{line}}. Si había una corrida abierta, termina en ese mismo momento. Donde tu planta lo pide, una corrida que se inicia mientras la primera pieza espera ser aceptada pregunta el motivo, y la corrida guarda lo que dijiste.</p>' },
      { title: 'Anota un lote nuevo', description: '<p>Cuando entra una bobina, un rollo o un lote de material nuevo, toca <strong>Anotar un lote</strong> y escríbelo. La corrida guarda cada uno con su hora.</p>' },
      { title: 'Planea lo que sigue', description: '<p>En la misma ventana, <strong>Planear como la siguiente</strong> deja una corrida en espera sin iniciarla. Aparece debajo de la que está abierta, e <strong>Iniciarla</strong> la empieza cuando llega su momento.</p>' },
      { title: 'Termínala', description: '<p><strong>Terminar</strong> cierra la corrida cuando la {{line}} deja de hacerla y todavía no sigue nada. Donde tu planta programa cambios, un cambio a la siguiente corrida lo hace por ti: termina la corrida al empezar, e inicia lo que dice que sigue al completarse.</p>' },
      { title: 'Haz una corrida de prueba', description: '<p>Para probar algo, o para correr uno de los {{products}} que todavía está en introducción, marca <strong>Es una corrida de prueba</strong> al iniciarla. La corrida que estaba abierta queda en espera y sigue sola cuando terminas la prueba. Los problemas reportados durante una corrida de prueba llevan su etiqueta, y Análisis de problemas los cuenta aparte de los números de todos los días. Uno de los {{products}} que todavía está en introducción solo corre como corrida de prueba hasta que su etapa diga que está liberado.</p>' },
      { title: 'Mira atrás, y corrige', description: '<p><strong>Corridas anteriores</strong> muestra lo que hizo la {{line}}, lo más reciente primero. Si una corrida se inició con lo que no era o se anotó tarde, corrígela ahí con el lápiz: lo que hace, su número, cuándo empezó y cuándo terminó. Di por qué: lo que decía antes se conserva. El lápiz junto a la corrida abierta corrige esa. Un problema muestra qué estaba haciendo la {{line}} cuando se reportó. Eso es un hecho de ese momento, nunca la causa.</p>' }
    ]
  },
  changeovers: {
    title: 'Programar y hacer un cambio',
    overview: 'Un cambio deja lista una {{line}} para lo que sigue: otro {{tooling}}, o un lavado o un cambio de bobina dentro de una corrida. Hacerlo con una lista de verificación lo mantiene igual cada vez, y los tiempos muestran si los cambios se hacen más rápido.',
    steps: [
      { title: 'Prográmalo', description: '<p>Abre <strong>Operación &gt; Estado de los cambios</strong> y toca <strong>Programar cambio</strong>. Elige su tipo en <strong>Tipo de cambio</strong>, la {{line}}, el {{tooling}} al que se cambia y la hora de inicio. Lo que la {{line}} tiene ahora ya se muestra. Un tipo que ocurre dentro de una corrida, como un lavado, no nombra {{tooling}}: déjalo vacío. El tipo trae su tiempo objetivo, que puedes cambiar para este cambio.</p>' },
      { title: 'Inícialo', description: '<p>Ese día, búscalo en <strong>Operación &gt; Próximos cambios</strong> y toca <strong>Iniciar</strong>. Donde la planta tiene una lista de verificación para un cambio, al iniciarlo llega la lista: toca <strong>Tareas</strong>. Una planta sin lista de verificación pasa directo a <strong>Terminar</strong>.</p>' },
      { title: 'Sigue la lista de verificación', description: '<p>Responde cada paso al hacerlo. Un paso que va después de otro espera hasta que ese esté respondido, y dice cuál. Donde un paso muestra los minutos que debe tomar, toca primero <strong>Empezar este paso</strong> y el tiempo que tomó queda a su lado. <strong>Guardar las respuestas</strong> guarda lo que llevas, para que alguien más pueda continuar; <strong>Terminar</strong> cierra la lista.</p>' },
      { title: 'Termínalo', description: '<p>Cuando la lista esté terminada, toca <strong>Terminar</strong>. La {{line}} ya muestra su nuevo {{tooling}}. Un cambio no se termina mientras su lista esté abierta.</p>' },
      { title: 'Di qué sigue después', description: '<p>En un cambio a la siguiente corrida, el formulario pregunta qué se hace después en la {{line}}: marca uno de los {{products}}, escribe un número, o las dos cosas, como al iniciar una corrida. Cuando el cambio empieza, la corrida que estaba abierta termina. Cuando se completa, lo que dijiste empieza solo y el tablero lo muestra. Si lo dejas vacío, no empieza nada. Un cambio dentro de una corrida, como un lavado, deja la corrida abierta.</p>' },
      { title: 'Abandona uno', description: '<p>Un cambio que se inició y no se va a terminar: en su tarjeta en <strong>Operación &gt; Próximos cambios</strong>, toca <strong>Abandonar</strong> y di por qué. Nada cambia en la {{line}}: lo que tenía se queda, la corrida que había terminado sigue, y el cambio se conserva con su motivo. Uno que no ha empezado se cancela.</p>' },
      { title: 'Nombra tus tipos', description: '<p>Debajo del formulario para programar, <strong>Tipos de cambio</strong> es la lista de tu planta: un cambio de dado, un lavado, un cambio de bobina. Cada uno es a la siguiente corrida o dentro de una corrida, y puede tener un tiempo objetivo en minutos. Un cambio conserva el nombre de su tipo como era, así que un tipo se puede renombrar o quitar después.</p>' },
      { title: 'Vigila los tiempos', description: '<p><strong>Tiempos de cambio</strong>, en la misma página, muestra el tiempo mediano de cada tipo de cambio, semana por semana.</p>' }
    ]
  },
  'changeover-checklists': {
    title: 'Armar la lista de verificación del cambio',
    overview: 'Una lista de verificación de cambio es la lista de pasos con la que se hace un cambio, en qué orden y cuánto debe tomar cada uno. Escríbela una vez y mejórala cuando el equipo encuentre formas más rápidas.',
    steps: [
      { title: 'Escribe una lista', description: '<p>Abre <strong>Configuración &gt; Listas de verificación de cambios</strong>, la pestaña <strong>Los chequeos</strong>, y toca <strong>Nuevo chequeo</strong>. Ponle un nombre. En <strong>Dónde se hace</strong>, elige un lugar para una lista propia, o déjalo para todos.</p>' },
      { title: 'Agrega los pasos', description: '<p>Agrega una pregunta por cada paso: hecho o no (pasa o falla), una lectura, una foto. Dale a un paso los minutos que debe tomar, y un encabezado para agrupar los pasos por quién los hace o por fase.</p>' },
      { title: 'Define qué espera a qué', description: '<p>En <strong>Va después de</strong>, marca los pasos que deben hacerse antes de este. En todo lo demás la gente puede trabajar en paralelo.</p>' },
      { title: 'Di qué cambios la piden', description: '<p>En <strong>Cada cuánto toca</strong>, <strong>Cuando empieza un cambio</strong> le da su propia copia a cada cambio que empieza. Donde tu planta tiene varios tipos de cambio, elige uno en <strong>Para qué tipo de cambio</strong> para separar la lista de un lavado de la de un cambio de dado.</p>' },
      { title: 'Guárdala', description: '<p>Toca <strong>Guardar el chequeo</strong>. Un cambio a una lista de verificación se firma con tu contraseña, salvo que las reglas de tu planta digan que no. Un cambio ya iniciado conserva la lista que recibió.</p>' }
    ]
  },
  'wall-display': {
    title: 'Poner el tablero en una pantalla de pared',
    overview: 'La pantalla de pared es el tablero hecho para leerse desde lejos: solo las líneas con un problema (en espera, en reparación o esperando piezas), en letra grande, y se actualiza sola.',
    steps: [
      { title: 'Ábrela', description: '<p>En la computadora conectada a la pantalla, inicia sesión y abre <strong>Operación &gt; Pantalla de pared</strong>. Pon el navegador en pantalla completa.</p>' },
      { title: 'Usa una cuenta hecha para eso', description: '<p>Pide a un administrador una cuenta marcada como <strong>Cuenta de pantalla / kiosco</strong>. No se le cierra la sesión por falta de uso, así que la pantalla sigue encendida todo el turno. Dale un rol que solo pueda ver el tablero.</p>' },
      { title: 'Enciende el sonido', description: '<p>Toca el interruptor al pie de la pantalla, que dice <strong>Sonido: apagado. Toca para oír una llamada urgente nueva</strong>. Desde entonces una llamada urgente nueva hace un sonido corto. El navegador pide un toque después de cada recarga: el interruptor dice entonces <strong>Sonido: toca para volver a encenderlo</strong>.</p>' },
      { title: 'Muestra una sola área', description: '<p>Una pantalla de pared puede mostrar las líneas de una sola área. Un administrador elige el área en <strong>Abre en</strong> al crear el enlace de la pantalla (siguiente paso).</p>' },
      { title: 'Que vuelva sola después de un corte de luz', description: '<p>Un administrador abre <strong>Configuración &gt; Configuración de la planta</strong> y, en <strong>Enlaces de pantalla de pared</strong>, toca <strong>Crear un enlace</strong>, elige la cuenta de pantalla y toca <strong>Crear el enlace</strong>. Pon ese enlace como página de inicio del navegador de la pantalla. La pantalla inicia sesión sola, sin teclado, cada vez que el navegador arranca. Una pantalla que entra así solo lee. <strong>Retirarlo</strong> detiene un enlace.</p>' }
    ]
  },
  'setup-sheets': {
    title: 'Ver y cambiar los ajustes de una {{line}}',
    overview: 'Una {{setupSheet}} guarda los valores estándar con los que una {{line}} debe trabajar: temperaturas, velocidades, presiones y lo que tu planta haya definido. Un valor cambiado en la {{line}} se guarda junto al estándar hasta que se devuelve o se hace el estándar. Cada cambio queda registrado con quién lo hizo y por qué.',
    steps: [
      { title: 'Ábrelos', description: '<p>En el tablero, toca <strong>Ajustes de {{Line}}</strong> en la tarjeta de la {{line}}. La ventana dice para qué es la hoja (el {{tooling}} que tiene la {{line}} y el {{product}} que está haciendo, donde tu planta guarda hojas así) y lista cada ajuste con sus límites y lo que tiene ahora.</p>' },
      { title: 'Cambia un valor en la {{line}}', description: '<p>Si tu rol lo permite, toca <strong>Cambiar en la {{line}}</strong> en un ajuste, escribe el valor y di <strong>Por qué</strong>. El estándar queda como está: la ventana muestra lo que hay ahora, el estándar, quién lo cambió y por qué. Un cambio hecho durante una corrida termina con esa corrida. <strong>Volver al estándar</strong> lo deshace.</p>' },
      { title: 'Cuida el estándar', description: '<p>Quienes cuidan el estándar pueden tocar <strong>Hacerlo el estándar</strong> en un valor cambiado en la {{line}}, o <strong>Cambiar el estándar</strong> para cambiar varios valores con un solo motivo. <strong>Copiar valores de otra hoja</strong> trae los valores de otra hoja del mismo tipo de {{line}}.</p>' },
      { title: 'Mira qué cambió', description: '<p><strong>Historial</strong> lista cada cambio de la hoja. Cada uno aparece también en la línea de tiempo de la {{line}}, así un problema se puede comparar con los ajustes de ese día.</p>' }
    ]
  },
  launches: {
    title: 'Lanza un producto, herramienta o cambio nuevo',
    overview: 'Un lanzamiento trae un producto, una herramienta o un cambio nuevo, etapa por etapa. Lo que cubre está en introducción desde el inicio, así que solo corre en corridas de prueba, y se libera con el lanzamiento.',
    steps: [
      { title: 'Abre uno', description: '<p>Abre <strong>Gestión &gt; Lanzamientos</strong> y toca <strong>Abrir un lanzamiento</strong>: su tipo, qué se lanza, los productos, el herramental y las líneas que cubre, y tu día y el del cliente. Su tipo da sus etapas y quién las firma.</p>' },
      { title: 'Prepara cada etapa', description: '<p>Cada etapa muestra lo que debe estar listo. Marca cada línea cuando lo esté, o agrega una. Una línea que apunta a un documento, un chequeo o una capacitación muestra cómo está ese registro.</p>' },
      { title: 'Firma la etapa', description: '<p>En la etapa en la que está, elige la función por la que firmas en <strong>Firmar por</strong>, agrega puntos abiertos si los hay (cada uno se vuelve una acción con responsable) y toca <strong>Firmar esta etapa</strong>. Cuando todas las funciones firmaron, sigue la etapa siguiente; la última libera el lanzamiento y lo que cubre.</p>' },
      { title: 'Mueve un día, o ponlo en pausa', description: '<p>Toca <strong>Moverlo</strong> junto a un día y di por qué: el primer día se guarda y cada movimiento se lista. <strong>Poner en pausa</strong> y <strong>Cancelarlo</strong> piden por qué. <strong>Correr esta etapa de nuevo</strong> empieza de nuevo las firmas de una etapa y guarda las que había.</p>' },
      { title: 'Guarda lo que enseñaron las corridas de prueba', description: '<p>Las corridas de prueba de sus productos y líneas se listan en el lanzamiento. Di lo que enseñó cada una, y guarda los comentarios de todos en un solo lugar. <strong>Imprimir el lanzamiento</strong> lo imprime en una página.</p>' },
      { title: 'Fija los tipos de lanzamiento', description: '<p>Quien administra los lanzamientos abre <strong>Tipos</strong> en la página de Lanzamientos: las etapas de cada tipo en orden, lo que debe estar listo en cada una y quién las firma. Un lanzamiento toma las etapas de su tipo cuando se abre. Los tipos y las funciones se agregan y renombran en Configuración de planta, Listas.</p>' }
    ]
  }
};

