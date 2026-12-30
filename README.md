# Entrenador de Ajedrez

App en español para entrenar ajedrez en **Android** y **Windows**: táctica, tus propios libros, aperturas, finales, partidas contra un rival de tu nivel y análisis con Stockfish. Sin cuentas, sin anuncios y con tus datos guardados en tu dispositivo.

<p>
<img src="docs/capturas/1-inicio.png" width="200" alt="Pantalla de inicio con el entrenamiento del día">
<img src="docs/capturas/3-libros-pdf.png" width="200" alt="Página de un libro en PDF con los diagramas reconocidos">
<img src="docs/capturas/4-aperturas.png" width="200" alt="Apertura Italiana en el tablero">
<img src="docs/capturas/6-analisis.png" width="200" alt="Análisis de una partida con el motor">
</p>

## Qué hace

- **Táctica:** problemas de la base abierta de Lichess, por tema y fase, con repaso de lo que fallas.
- **Libros:** importa PDF, EPUB o PGN; reconoce los diagramas, también en PDF escaneados.
- **Aperturas y finales:** guías, repertorio propio y práctica contra la defensa perfecta.
- **Jugar y analizar:** rival con errores humanos, Stockfish 19 y revisión de partidas.
- **Preparar rivales:** a partir de sus partidas públicas de Lichess o Chess.com.

## Compilar

Hace falta [Node.js](https://nodejs.org). Trabaja en una carpeta que no se sincronice con la nube.

```
npm ci
npm run typecheck
npm start          # abre la app de escritorio
npm run dist       # crea el instalador de Windows en release/
```

Para Android hacen falta también Android Studio, `JAVA_HOME` apuntando a su carpeta `jbr` y `android/local.properties` con la línea `sdk.dir=` de tu SDK:

```
npm run mobile
cd android
./gradlew assembleDebug
```

Más detalles en [mobile/LEEME.md](mobile/LEEME.md).

## Privacidad

El desarrollador no recibe datos. La app consulta servicios públicos de Lichess y Chess.com en algunas funciones; la [política de privacidad](https://yoider00.github.io/entrenador-ajedrez/privacidad.html) explica qué se envía.

## Licencia

Copyright © 2026 yoider00. Software libre bajo la [GNU GPL, versión 3 o posterior](LICENSE), sin garantía.

Incluye trabajo de otros autores, con sus licencias en [AVISOS-DE-TERCEROS.txt](public/AVISOS-DE-TERCEROS.txt) y [AVISOS-MOVIL.txt](mobile/AVISOS-MOVIL.txt). El motor de `public/engine` procede sin cambios del paquete de npm [`stockfish` 19.0.2](https://www.npmjs.com/package/stockfish/v/19.0.2); su código fuente está en [nmrugg/stockfish.js](https://github.com/nmrugg/stockfish.js) y [official-stockfish/Stockfish](https://github.com/official-stockfish/Stockfish).

Este proyecto no está afiliado a Lichess, Chess.com ni Stockfish.
