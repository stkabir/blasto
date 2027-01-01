# Blasto — Balance del juego (v2.0.1)

Valores en código: `src/core/constants.ts` y `src/systems/difficulty.ts`.

## Jugador
| Parámetro | Valor |
|-----------|-------|
| Cadencia de disparo | `fireRate` 25 ms; con el paso fijo de 16,7 ms sale 1 disparo cada ~33 ms (≈30/s) |
| Daño por impacto | 1 |
| DPS de referencia | 30 (1 cañón); ~90 con triple disparo si impactan todas |
| Velocidad | 350 px/s |
| Radio de colisión | 18 |
| Movimiento | Solo izquierda/derecha, disparo automático hacia arriba |

## Naves
| ID | Nombre | Color por defecto |
|----|--------|-------------------|
| wing | Ala | #a3e635 |
| crescent | Media Luna | #cbd5e1 |
| interceptor | Interceptor | #22d3ee |
| raptor | Raptor | #f43f5e |
| titan | Titán | #f59e0b |
| mantis | Mantis | #e879f9 |

Todas tienen el mismo radio de colisión; el diseño es solo visual.

## Estilos de disparo
| ID | Nombre |
|----|--------|
| glow | Brillo |
| elongated | Alargado |
| dual | Doble |
| beam | Láser |
| spark | Chispa |
| vortex | Vórtice |
| plasma | Plasma |

Todos hacen el mismo daño.

## Asteroides
| Tipo | HP | Caída (px/s) | Radio | Se divide en | HP efectivo* |
|------|----|--------------|-------|--------------|--------------|
| LIGHT | 10 | 70 | 20 | — | 10 |
| MED | 20 | 50 | 28 | 2 × LIGHT | 40 |
| BLUE | 35 | 50 | 30 | 2 × MED | 115 |
| PURPLE | 50 | 40 | 38 | 2 × BLUE | 280 |
| RED | 100 | 30 | 46 | 2 × PURPLE | 660 |

\* HP efectivo = daño total para limpiarlo, contando sus divisiones.

Al dividirse, los hijos saltan hacia arriba (−80 a −120 px/s) y se abren a los lados; a los 500 ms vuelven a su velocidad de caída.

## Olas
- Cada ola tiene 3 fases. En la fase 3 de cada 5ª ola aparece un jefe.
- **Presupuesto por fase** (HP efectivo) = `90 × multiplicador de ola × [1.0, 1.3, 1.6] × dificultad`.
- **Multiplicador en sierra** (bloques de 5 olas): +10 % por ola dentro del bloque y +60 % por bloque. Después de cada jefe, la ola siguiente da un respiro.
- **Tipos disponibles**: LIGHT y MED desde la ola 1, BLUE desde la 3, PURPLE desde la 7, RED desde la 12. La fase 1 nunca usa el tipo más pesado disponible.
- **Ritmo**: tras cada asteroide se espera `HP efectivo / (presión × 30)`, con un mínimo de 250 ms y un máximo de 2500 ms, ±15 %. La presión va de 0,55 en la ola 1 hasta 1,0 (+0,025 por ola).
- **Pausas**: 600 ms entre fases en las olas 1-3 y 1000 ms después; 1500 ms entre olas.
- **Posición**: por carriles, nunca repite los 2 últimos. La cola corre en tiempo de juego, así que respeta la pausa y el congelar.
- **Duración simulada**: ola 1 ≈ 33 s, ola 10 ≈ 39 s, ola 20 ≈ 50 s, ola 29 ≈ 74 s.

## Dificultad adaptativa
- Factor entre 0,8 y 1,3, que cambia como máximo ±0,05 por fase.
- Mide en cada fase los asteroides escapados frente a los que salieron, los golpes recibidos y el tiempo para limpiarla frente al esperado.
- Escala el presupuesto de asteroides, el ritmo de aparición, el HP de los jefes y su cadencia de disparo.
- Usar "Continuar" lo baja 0,1.
- Se guarda en `blasto_skill`; la siguiente partida empieza con el valor guardado, limitado entre 0,85 y 1,15.

## Empezar en una ola avanzada
- Olas disponibles: 1, 6, 11, 16, 21 y 26. Cada una se desbloquea al alcanzarla (`blasto_bestWave`).
- Se elige en el Hangar, en el botón "Desde la ola N".
- Se empieza con puntaje 0 (sin los bonos de las olas saltadas) y con triple disparo.

## Jefes
- Los cuatro primeros salen en este orden: Jefe Alien → Nave de Asalto → Asteroide Madre → Serpiente. Después salen al azar sin repetir el anterior.
- **HP** = `30 DPS × TTK × factor de acierto × dificultad`. El tiempo objetivo para matarlo (TTK) va de 12 s en la ola 5 a 25 s en la ola 30.
- **Fase 2** (al bajar del 50 % de HP, aviso "¡FURIA!"): dispara 15 % más rápido y cambia de patrón.
- Al destruirlo: **+5000 puntos**.

| Jefe | Factor de acierto | Movimiento | Ataque | Fase 2 |
|------|-------------------|------------|--------|--------|
| Jefe Alien (`horizontal`) | 0,70 | Cruza de lado a lado a 100 px/s | 1 bala cada 600 ms a 225 px/s | 2 balas en V |
| Nave de Asalto (`pattern`) | 0,75 | Cruza de lado a lado a 130 px/s | Abanico de 3 cada 800 ms a 250 px/s | Abanico de 5 |
| Asteroide Madre (`asteroid_spawner`) | 0,90 | Sube y baja en el centro | Suelta un MED cada 2 s | Cada 1,4 s |
| Serpiente (`serpent`) | 0,80 | Zigzag, baja hasta el 55 % de la pantalla y vuelve | Abanico de 3 desde la cabeza cada 900 ms + una bala del cuerpo cada 2,4 s | Abanico de 5, cuerpo cada 1,6 s, zigzag más rápido |

**Serpiente**: cabeza y 9 segmentos. El HP se reparte 40 % para la cabeza y 60 % para los segmentos. Cada segmento destruido la acelera un 6 %; al destruir la cabeza muere el jefe.

### HP por ola (dificultad 1,0)
| Ola | Jefe Alien | Asteroide Madre | Nave de Asalto | Serpiente |
|-----|-----------|-----------------|----------------|-----------|
| 5 | 252 | 324 | 270 | 288 |
| 10 | 307 | 394 | 329 | 350 |
| 15 | 361 | 464 | 387 | 413 |
| 20 | 416 | 535 | 446 | 475 |
| 25 | 470 | 605 | 504 | 538 |
| 30 | 525 | 675 | 563 | 600 |

## Power-ups
- Cada 10 asteroides destruidos se intenta soltar uno:
  - **Vida**: 8 % (solo si no tienes una activa).
  - Si no sale vida, **15 %** de que salga uno normal.
- Pesos de los normales: Triple 40 %, Cohete 20 %, Escudo 20 %, Congelar 20 %.
- Son cristales: se recogen con **7 disparos** o tocándolos con la nave. Caen a 60 px/s (30 px/s con Congelar).
- **Un solo espacio**: el primer cristal recogido queda orbitando la nave hasta usarlo (doble toque / doble clic / clic derecho / Espacio).
- Si recoges otro teniendo uno guardado, el nuevo se activa al instante y el guardado sigue orbitando.
- La **Vida** no ocupa el espacio: se aplica al recogerla.
- Si recoges uno que ya tienes activo, su tiempo se reinicia (no se suma).

| Power-up | Efecto | Duración |
|----------|--------|----------|
| Triple | Disparo central + 2 laterales a ±12° | 10 s |
| Cohete | Destruye el asteroide más grande | Instantáneo |
| Escudo | Bloquea cualquier impacto | 10 s |
| Congelar | Asteroides al 50 % de velocidad (no afecta jefes ni balas) | 8 s |
| Vida | Absorbe 1 impacto y da 4 s de invulnerabilidad | Hasta recibir un golpe |

## Puntaje
| Acción | Puntos |
|--------|--------|
| Cada impacto de bala | 1 |
| Asteroide destruido | HP × 3 |
| Fase completada | +3000 |
| Ola completada | +3000 |
| Nuevo bloque de 5 olas | +10000 |
| Jefe destruido | +5000 |

Los puntos de impactos, asteroides y jefes se multiplican por `1 + ola × 0,05`.

## Continuar y envío del puntaje
- Se puede continuar **una vez por partida**: en Android viendo un anuncio y en web gratis.
- El puntaje se guarda y se envía **una sola vez**: en la muerte final o al salir de la pantalla de game over (reiniciar, menú o app en segundo plano).
