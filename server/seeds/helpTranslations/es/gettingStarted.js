// server/seeds/helpTranslations/es/gettingStarted.js
// seeds/help/gettingStarted.js in Spanish, by slug. Draft (beta) like the rest of the Spanish.

module.exports = {
  'sign-in': {
    title: 'Iniciar sesión',
    overview: 'Inicias sesión con tu correo y una contraseña o, si no tienes correo de trabajo, con tu número de gafete y un PIN. Un administrador crea tu cuenta; nadie puede crear la suya.',
    steps: [
      { title: 'Inicia sesión', description: '<p>Escribe tu correo o tu número de gafete en <strong>Correo o número de gafete</strong>, luego tu contraseña o PIN, y toca <strong>Iniciar sesión</strong>.</p>' },
      { title: 'En una tableta compartida', description: '<p>En una tableta que la planta registró, la página de inicio de sesión lista nombres: toca el tuyo y escribe solo tu PIN. Deja sin marcar <strong>Mantener la sesión iniciada</strong> y, cuando te vayas, toca tu nombre en la barra de menú y luego <strong>Cerrar sesión</strong>. Una pantalla que se queda sin uso cierra la sesión sola, después de un aviso.</p>' },
      { title: 'Si te pide un código', description: '<p>Algunos roles necesitan un segundo paso. Abre tu app de autenticación y escribe su código de 6 dígitos. La primera vez, la app te guía para configurarla y te da códigos de respaldo: guárdalos en un lugar seguro.</p>' },
      { title: 'Olvidaste tu contraseña o tu PIN', description: '<p>Pídeselo a un administrador. Te pone uno nuevo, y después puedes cambiar la contraseña en tu <strong>Perfil</strong>. Un PIN solo lo cambia un administrador.</p>' },
      { title: 'Cuenta bloqueada', description: '<p>Después de varios intentos fallidos la cuenta se bloquea por un rato. Espera a que pase el tiempo indicado, o pide a un administrador que la desbloquee.</p>' }
    ]
  },
  'find-your-way': {
    title: 'Ubícate en la app',
    overview: 'El tablero muestra cada {{line}} y lo que tiene abierto. Todo lo demás está en los menús de arriba. Ves solo lo que tu rol puede usar, así que tus menús pueden ser más cortos que los de un compañero.',
    steps: [
      { title: 'Lee el tablero', description: '<p>Cada tarjeta es una {{line}}. Rojo significa que se reportó un problema y nadie lo atiende aún. Ámbar significa que alguien lo atiende. Azul significa que espera un arreglo a largo plazo. Una {{line}} sin ninguno de estos colores no tiene nada abierto.</p>' },
      { title: 'Di en qué {{lines}} estás hoy', description: '<p>Arriba de las tarjetas, un botón nombra las {{lines}} en las que estás hoy: las de siempre, hasta que digas otra cosa. Tócalo y elige las {{lines}} de hoy; lo que elijas vale por hoy. <strong>Solo mis {{lines}}</strong> deja en el tablero solo esas, y el mismo botón vuelve a mostrarlas todas.</p>' },
      { title: 'Abre una {{line}}', description: '<p>Toca una tarjeta para abrir la {{line}}: en su ventana se reporta un problema y se trabaja en él. <strong>Ordenar por prioridad</strong> y <strong>Ordenar por nombre</strong> cambian el orden de las tarjetas.</p>' },
      { title: 'Los menús', description: '<p><strong>Operación</strong> tiene el trabajo diario: el tablero, el reporte de turno, los análisis y los módulos que usa tu planta. <strong>Gestión</strong> tiene la planeación. En <strong>Configuración</strong> se guardan las listas, las personas y los ajustes de la planta.</p>' },
      { title: 'Bajo tu nombre', description: '<p>Toca tu nombre para elegir tu <strong>Idioma</strong> y la <strong>Apariencia</strong> (clara u oscura), para abrir tu <strong>Perfil</strong> y para salir con <strong>Cerrar sesión</strong>.</p>' },
      { title: 'Ayuda', description: '<p><strong>Ayuda</strong>, en la barra de menú, abre estos artículos. Busca una palabra o abre una categoría. Ves los artículos de las partes de la app que puedes usar.</p>' }
    ]
  },
  'report-a-problem': {
    title: 'Reportar un problema en una {{line}}',
    overview: 'Cuando algo falla en una {{line}}, repórtalo desde el tablero para que mantenimiento lo vea al momento, en todas las pantallas.',
    steps: [
      { title: 'Abre la {{line}}', description: '<p>En el tablero, toca la {{line}} donde está el problema, o <strong>Reportar un problema</strong> en su tarjeta. Su ventana también muestra lo que ya está abierto ahí.</p>' },
      { title: 'Elige el problema', description: '<p>Primero se ofrecen los problemas que más se reportan en esa {{line}}: toca uno, o busca otro por su nombre.</p>' },
      { title: 'Agrega lo que viste', description: '<p>Si la {{line}} tiene {{stations}}, elige la {{station}}. Escribe unas palabras sobre lo que pasó y, si ayuda, agrega una foto. Luego toca <strong>Enviar el problema</strong>.</p>' },
      { title: 'Di si es urgente, y a quién necesitas', description: '<p>Marca <strong>Urgente</strong> cuando no puede esperar: las llamadas urgentes van primero en la tarjeta de la {{line}}. En <strong>Pedir a (opcional)</strong> puedes nombrar un oficio (un electricista) o una persona. Ambos se ven en el tablero junto a la llamada. Puedes quitar la urgencia después con <strong>Más</strong> y <strong>No es urgente</strong> en tu propia llamada. También puedes decir qué hace la {{line}}: parada, o <strong>Trabaja, pero mal</strong>. Nadie tiene que decirlo. Una {{line}} parada va primero en el tablero, luego una que trabaja mal. La aplicación no suma ese tiempo.</p>' },
      { title: 'Algo que no es un problema', description: '<p>En <strong>U otro tipo de llamada</strong> están las otras cosas que tu planta te deja enviar: espera de material, se necesita calidad, se necesita ayuda. Toca una, agrega unas palabras si ayudan, y envía. Una llamada así no tiene causa que buscar: quien llega toca <strong>Cerrar</strong> cuando está atendida, y tú puedes cerrar la tuya. Un tipo que tu planta puso como solo para contar se cierra solo al enviarlo; está para que la planta cuente cuántas veces pasa.</p>' },
      { title: 'Cuando nada de la lista sirve', description: '<p>Toca <strong>Otra cosa</strong> y di qué es en pocas palabras, o agrega una foto sin decir nada. Se reporta como cualquier problema. Quien cuida la lista de problemas de tu planta lo agrega después a la lista, para que la próxima vez esté ahí para tocarlo.</p>' },
      { title: '¿Lo enviaste en la {{line}} equivocada?', description: '<p>Abre tu reporte y toca <strong>Más</strong>, luego <strong>Pasar a otra {{line}}</strong>, elige la correcta y toca <strong>Pasarlo</strong>. Conserva quién lo reportó y cuándo, y una nota dice de dónde vino. Un supervisor puede pasar el reporte de cualquiera. Si lo mismo ya está abierto en la {{line}} correcta, la aplicación lo dice: repórtalo ahí y quita este.</p>' },
      { title: 'Mira cómo lo atienden', description: '<p>La {{line}} se pone roja en el tablero. Cuando alguien empieza a trabajar en él, se pone ámbar; cuando se resuelve, el color desaparece.</p>' },
      { title: 'Mira qué pasó con él', description: '<p>Cuando tu reporte se resuelve, el tablero te avisa: quién lo resolvió, cuánto tardó, la causa y lo que se hizo. Toca <strong>Entendido</strong> para cerrar el aviso. <strong>Mis reportes</strong>, bajo tu nombre en la barra de menú, muestra lo que reportaste en los últimos 7 días y cómo va cada uno.</p>' },
      { title: 'Sin red', description: '<p>Si no se puede llegar al servidor, el reporte se guarda en el dispositivo y la página dice "sin enviar" arriba. Se envía solo cuando el servidor responde, como tuyo: en una tableta compartida espera a que vuelvas a iniciar sesión. No hay que escribir nada dos veces.</p>' }
    ],
    additionalContent: '<p>Si el mismo problema ya está abierto en esa {{line}}, se te pide decir qué pasa esta vez y tocar <strong>Registrar recurrencia</strong>, para que cuente como que volvió a pasar y no como un segundo problema.</p><p>Si el problema está marcado como de calidad, la app también pregunta si hay producto retenido, cuando tu rol se encarga de las retenciones.</p>'
  },
  'your-profile': {
    title: 'Tu perfil, tu idioma y tu contraseña',
    overview: 'Tus propios ajustes están bajo tu nombre, en la barra de menú: el idioma en que lees la app, pantalla clara u oscura, tu contraseña y la verificación en dos pasos.',
    steps: [
      { title: 'Idioma', description: '<p>Toca tu nombre y elige un idioma en <strong>Idioma</strong>. Cambia la app solo para ti. Los nombres que tu planta escribió, como los problemas y las causas raíz, aparecen en tu idioma donde la planta los haya capturado.</p>' },
      { title: 'Clara u oscura', description: '<p>En <strong>Apariencia</strong>, elige <strong>Claro</strong>, <strong>Oscuro</strong> o <strong>Igual que este dispositivo</strong>. La elección se guarda en el dispositivo que estás usando, así que una tableta compartida y tu teléfono pueden ser distintos.</p>' },
      { title: 'Cambia tu contraseña', description: '<p>Abre <strong>Perfil</strong> y toca <strong>Cambiar contraseña</strong>. Escribe tu contraseña actual, luego la nueva dos veces, y confirma.</p>' },
      { title: 'Verificación en dos pasos', description: '<p>En tu <strong>Perfil</strong>, toca <strong>Activar la verificación en dos pasos</strong>, escanea el código QR con una app de autenticación, escribe el código que muestra y toca <strong>Verificar y activar</strong>. Guarda los códigos de respaldo: se muestran una sola vez.</p>' }
    ],
    additionalContent: '<p>Si inicias sesión con un número de gafete y un PIN, pide a un administrador que cambie el PIN.</p>'
  },
  'my-stats': {
    title: 'Ver tus propios números',
    overview: 'Mis estadísticas cuenta lo que reportaste y lo que resolviste en un periodo, con tu tiempo promedio de solución.',
    steps: [
      { title: 'Ábrelas', description: '<p>Toca tu nombre en la barra de menú y luego <strong>Mis estadísticas</strong>.</p>' },
      { title: 'Elige el periodo', description: '<p>En <strong>Filtros</strong>, elige el <strong>Periodo</strong>: los últimos 7, 30 o 90 días, o el último año.</p>' },
      { title: 'Lee los números', description: '<p><strong>Problemas reportados</strong> y <strong>Problemas resueltos</strong> cuentan tus reportes y tus soluciones. <strong>Problemas de calidad</strong> cuenta los que tuvieron una retención. El <strong>Tiempo promedio de solución</strong> sale de las horas que la gente registró, no de las {{lines}}.</p>' }
    ]
  },
  'something-is-missing': {
    title: 'Falta un menú, un botón o una página',
    overview: 'La app muestra a cada persona lo que su rol puede usar y lo que la planta tiene activado. Cuando algo que esperabas no está, casi siempre es por una de estas razones.',
    steps: [
      { title: 'Tu rol no lo incluye', description: '<p>Un menú o un botón que no puedes usar no se muestra, y una página que no puedes abrir dice <strong>Acceso denegado</strong>. Pide a un administrador que lo agregue a tu rol.</p>' },
      { title: 'El módulo está apagado', description: '<p>Una página que dice que está apagada para esta planta es de un módulo que nadie activó. Un administrador puede activarlo en <strong>Configuración &gt; Configuración de la planta</strong>.</p>' },
      { title: 'El tablero parece atrasado', description: '<p>Un aviso en el tablero dice cuando se está reconectando o está sin conexión. Se recarga solo; revisa la red de tu dispositivo si el aviso no se quita.</p>' },
      { title: 'Un problema no está en la lista', description: '<p>Solo un administrador agrega problemas, causas raíz y acciones a las listas de la planta. Reporta el más parecido, explica la diferencia en los comentarios y pide que actualicen la lista.</p>' }
    ],
    additionalContent: '<p>Si nada de esto aplica, cuéntale a tu supervisor o a un administrador qué estabas haciendo y qué decía la pantalla.</p>'
  }
};
