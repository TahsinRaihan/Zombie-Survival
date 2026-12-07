# Zombie Survival 3D

A fast-paced 3D zombie survival game built with Python, PyOpenGL, and GLUT. Fight off waves of different zombie types, collect power-ups, manage your ammo accuracy, and switch between first-person and third-person camera views.

---

### [▶ Play Live in Browser (PC & Mobile)](https://tahsinraihan.github.io/Zombie-Survival/)


## Game Controls

### Movement and Actions
| Key / Input | Action |
| :--- | :--- |
| **W** | Move forward |
| **S** | Move backward |
| **A** | Turn left |
| **D** | Turn right |
| **Left Click** | Shoot bullet |
| **P** | Pause / Resume game |
| **R** | Restart game (after Game Over) |

### Camera and Modes
| Key / Input | Action |
| :--- | :--- |
| **V** or **Right Click** | Toggle First-Person / Third-Person camera |
| **Arrow Up / Down** | Adjust third-person camera height |
| **Arrow Left / Right** | Orbit third-person camera around the player |
| **C** | Toggle Cheat Mode (Auto-aim & Auto-fire) |

---

## Gameplay Mechanics

* **Zombie Types**:
  * **Normal (Green)**: Standard speed and durability.
  * **Runner (Blue)**: High movement speed, low health.
  * **Tank (Red)**: Large and slow, with high durability.
* **Wave Progression**: Every 5 kills advances the wave level (up to Wave 10), increasing zombie speed and total spawn count.
* **Accuracy Mechanic**: Missing **10 bullets** results in an instant Game Over.
* **Pickups and Power-Ups**:
  * **Health Orbs (Pink)**: Restores 1 HP (Max 5 HP).
  * **Shields (Purple)**: Absorbs the next incoming zombie attack.
  * **Weapon Upgrades (Cyan)**: Increases bullet damage to eliminate higher-health enemies faster.
* **Cheat Mode**: Automatically tracks, rotates toward, and fires homing bullets at the nearest target.

---

## Prerequisites and Installation

1. Python 3.8 or higher.
2. Install the required dependencies:

```bash
pip install PyOpenGL PyOpenGL_accelerate
