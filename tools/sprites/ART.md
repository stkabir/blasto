# Guía de arte de Blasto

Look 3D pre-renderizado, visto desde arriba. Los modelos son código (Three.js) y se convierten en WebP con `pnpm run sprites`. El juego solo dibuja imágenes.

```
pnpm run sprites                      # todo
pnpm run sprites ship:interceptor     # una pieza
pnpm run sprites hangar rock:RED      # un tipo completo y una pieza
```

Se generan `assets/sprites/`, `assets/bg/` y `src/assets/manifest.ts`. Todo se versiona en git: Docker y Android no necesitan Chrome.

## Reglas

- **Escala:** 1 unidad del modelo = radio de colisión. El cuadro mide 3 unidades por lado, así que nada sale de ±1.5.
- **Silueta primero:** cada pieza se reconoce en negro a tamaño de juego. Si no, se cambia la forma, no la textura.
- **Jugador:** metal claro, puntas hacia arriba, paneles con el color elegido.
- **Enemigos:** roca o metal oscuro, masas pesadas, núcleo o grietas que brillan.
- **Luz:** principal desde arriba a la izquierda. Las rocas se hornean con luz cenital porque giran; el juego les pone encima una sombra fija.
- **Detalle:** pocos paneles grandes. El detalle fino se vuelve ruido a 48 px.
- **Brillo:** solo motores, cañones, cabina y cristales. Sin blancos quemados: debe notarse el color.
- **Fondos:** más oscuros y menos saturados que balas y enemigos.

## Capas de una nave

| Capa | Contenido | En el juego |
|------|-----------|-------------|
| `base` | Casco metálico | Se dibuja tal cual |
| `paint` | Paneles pintables, en gris | Se multiplica por el color del jugador |
| `glow` | Luces, blanco con alfa = intensidad | Se tiñe y se suma (`lighter`) |

## Hojas

| Hoja | Cuadros | Tamaño del cuadro |
|------|---------|-------------------|
| `ship-<id>` | 9 inclinaciones × 3 capas | 192 px |
| `hangar-<id>` | 12 poses (4 × 3) × 3 capas | 352 px |
| `ship-thumbs` | 1 por nave × 3 capas | 128 px |
| `rock-<tipo>` | 3 estados de daño × 3 variantes | 128 a 288 px |
| `boss-horizontal` | 12 giros del anillo + ojo | ver manifest |
| `boss-pattern` | Casco + torreta | ver manifest |
| `boss-asteroid-spawner` | 3 estados de daño | ver manifest |
| `boss-serpent` | Cabeza, mandíbula, vértebra, vértebra dañada, cola | ver manifest |
| `powerups` | 24 giros × 5 cristales + misil | 112 px |
| `shots` | 8 cuadros × 8 estilos, en 2 mitades: cuerpo (se tiñe) y núcleo | 80 × 160 px |
| `bg/<id>`, `-body`, `-thumb` | Cielo repetible 1:2, planeta y miniatura | |

Límite: 300 KB por fondo o secuencia del Hangar, 2 MB en la carga inicial.
