# Blasto — Documento de diseño (v2.0.0)

## Concepto
Shooter arcade vertical en 2D con estética vector/neón. El jugador maneja una nave en la parte inferior que dispara sola hacia arriba y solo se mueve a los lados. Hay que destruir asteroides que se dividen al romperse y derrotar a un jefe cada 5 olas. Se juega en navegador (blasto.pro) y en Android.

## Controles
- Arrastrar el dedo o el mouse, o usar las flechas, para mover la nave.
- Disparo automático.
- Pausa: tocar el nombre del jugador, o las teclas P / Escape. La partida también se pausa sola al pasar la app a segundo plano.

## Ciclo de juego
1. La partida empieza en la ola 1, o en una ola avanzada ya desbloqueada (Personalizar → AJUSTES).
2. Cada ola tiene 3 fases de asteroides con una pausa corta entre ellas.
3. En la fase 3 de cada 5ª ola aparece un jefe.
4. La dificultad sube en forma de sierra y además se adapta a cómo juega cada uno.
5. Un golpe es game over, salvo que tengas escudo o vida. Se puede continuar una vez por partida.

Detalle de números en `BALANCE.md`.

## Contenido
- **Asteroides**: 5 tamaños que se dividen en 2 del tamaño anterior.
- **Jefes**:
  - Jefe Alien: platillo.
  - Nave de Asalto: alas en flecha.
  - Asteroide Madre: suelta asteroides.
  - Serpiente: cuerpo de segmentos destructibles.

  Todos tienen animación de entrada, fase 2 al 50 % de HP, aviso antes de disparar y una secuencia de muerte con cámara lenta.
- **Power-ups**: Triple, Cohete, Escudo, Congelar y Vida. Se activan acertándoles 7 disparos.
- **Personalización** (todo gratis):
  - 6 naves: Ala, Media Luna, Interceptor, Raptor, Titán y Mantis;
  - 10 colores;
  - 7 estilos de disparo;
  - 9 fondos.

## Pantallas
- **Inicio**: nombre del jugador, Continuar partida (si hay una guardada), Iniciar (muestra la ola elegida), Personalizar, Cómo Jugar y Clasificación.
- **Personalizar**: pestañas COLOR, NAVES, DISPAROS, FONDO y AJUSTES (ola inicial).
- **Juego**: HUD con jugador, puntaje (sube animado), ola/fase y récord.
- **Pausa**: Continuar, Volver al inicio y Sonido.
- **Game over**: puntaje final, Continuar (una vez), clasificación y cambio de nombre.

## Monetización
- Solo anuncios en Android: banner en los menús y video con recompensa para continuar.
- No hay compras dentro de la app.
- El inicio de sesión con Google está en la rama `feature/google-login` (desactivado).

## Persistencia (localStorage)
| Clave | Contenido |
|-------|-----------|
| `blasto_playerName` | Nombre del jugador |
| `blasto_high` | Récord |
| `blasto_leaderboard` | Top 5 local |
| `blasto_playerDesign`, `blasto_playerColor`, `blasto_bulletStyle`, `blasto_background` | Personalización |
| `blasto_bestWave`, `blasto_startWave` | Ola más alta alcanzada y ola inicial elegida |
| `blasto_skill` | Factor de dificultad adaptativa |
| `blasto_savedGame` | Partida guardada al volver al menú desde la pausa |
| `blasto_playtest` | Log de las últimas 20 partidas (para balance) |

## Tecnología
- TypeScript + HTML5 Canvas 2D, empaquetado con esbuild.
- Calidad gráfica adaptativa (alta, media o baja según los FPS).
- Android con Capacitor 8 (`pro.blasto.game`).
- Leaderboard global en `https://api.blasto.pro` (Node + Express + MySQL).
