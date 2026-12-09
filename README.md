# Zombie Survival 3D

**[Play Live in Browser (PC & Mobile)](https://tahsinraihan.github.io/Zombie-Survival/)**

A fast-paced 3D zombie survival shooter originally built with Python, PyOpenGL, and GLUT, and expanded into a full-featured Three.js WebGL web application for desktop and mobile browsers. Fight off waves of enemies, battle bosses, unlock weapons and character skins, complete missions, and switch between first-person and third-person camera views.

---

## Live Deployment

Play directly in your browser without installation via GitHub Pages:
`https://tahsinraihan.github.io/Zombie-Survival/`

---

## Key Features

### Web Edition (Three.js / WebGL)
* **Progression and Level System**: Multiple themed levels with progressive unlocks and boss encounters.
* **Multiple Game Modes**: Selectable survival experiences accessible from the main menu.
* **Weapon Arsenal**: 8 switchable weapon tiers (`1`–`8`) with upgradeable damage and floating damage feedback numbers.
* **A* Auto-Survival AI**: Toggleable autonomous survival mode (`O` key or HUD button) featuring A* pathfinding navigation, target prioritization, and automatic evasion.
* **Threat Radar**: Real-time circular radar displaying nearby zombies, bosses, pickups, and obstacles.
* **Shop, Skins, and Missions**: Earn coins from kills and mission objectives to unlock and equip new character skins and weapon appearances.
* **Save System and Settings**: Persistent local progress saving alongside customizable audio volume, mouse sensitivity, graphics quality (Low, Medium, High), language selection (English, Spanish, French), and a Colorblind Assist mode.
* **Desktop and Mobile Support**: Full keyboard and mouse controls on PC, plus an automatic virtual joystick, touch-drag camera, and on-screen action buttons for phones and tablets.

### Desktop Edition (Python / PyOpenGL)
* **Classic 3D Survival**: Built from scratch using OpenGL primitives (`glutSolidCube`, `glutSolidSphere`, `gluCylinder`) and `gluLookAt` camera transformations.
* **Wave Escalation**: Every 5 kills advances the wave level (up to Wave 10), increasing zombie count and movement speed.
* **Accuracy Constraint**: Missing 10 bullets results in an immediate Game Over.

---

## Game Controls

### Desktop Controls (Web & Python)
| Key / Input | Action |
| :--- | :--- |
| **W / S** | Move forward / Move backward |
| **A / D** | Turn left / Turn right |
| **Left Click / Space** | Fire weapon |
| **1 - 8** | Switch weapons (Web Edition) |
| **V** or **Right Click** | Toggle First-Person / Third-Person camera |
| **Arrow Up / Down** | Adjust third-person camera height |
| **Arrow Left / Right** | Orbit third-person camera around the player |
| **O** | Toggle A* Auto-Survival mode (Web Edition) |
| **C** | Toggle Cheat Mode (Auto-aim & homing bullets) |
| **P** | Pause / Resume game |
| **R** | Restart / Retry after Game Over |
| **ESC** | Open Menu (Web Edition) |

### Mobile Controls (Web Edition)
| Input | Action |
| :--- | :--- |
| **Left Virtual Joystick** | Move forward/backward and turn |
| **FIRE Button** | Fire weapon |
| **Screen Drag** | Orbit and adjust third-person camera height |
| **Top Action Buttons** | Toggle Camera View, Auto-Survival, Cheat Mode, Pause, and Menu |

---

## Gameplay Mechanics

* **Enemy Types and Bosses**:
  * **Normal (Green)**: Balanced movement speed and durability.
  * **Runner (Blue)**: High movement speed with lower health.
  * **Tank (Red)**: Large, slow-moving unit with high durability.
  * **Bosses**: High-health stage bosses with dedicated top-screen health bars.
* **Pickups and Power-Ups**:
  * **Health Orbs (Pink)**: Restores 1 HP (up to Max 5 HP).
  * **Shields (Purple)**: Absorbs incoming zombie attacks while active.
  * **Weapon Upgrades (Cyan)**: Increases weapon power level and damage output.

---

## Project Structure

```text
Zombie-Survival/
├── index.html                        # WebGL entry point, HUD, and menus
├── js/
│   ├── phase0_foundations.js         # Core Three.js scene, player, arena, and physics
│   ├── phase1_menus_save.js          # Menus, settings, save storage, and shop/missions
│   ├── phase2_enemies_bosses.js      # Enemy AI, bosses, A* navigation, and threat radar
│   ├── phase3_levels_weapons_modes.js# Level progression, 8-weapon system, and game modes
│   └── phase4_polish.js              # Audio synthesis, damage numbers, and accessibility
├── Zombie Survival.py                # Original standalone Python/PyOpenGL desktop game
└── README.md                         # Project documentation
```

---

## Running Locally

### Option 1: Web Version
Because the web edition loads modular JavaScript files, serve the directory over a local HTTP server rather than opening `index.html` directly via `file://`:

```bash
python -m http.server 8000
```
Then open `http://localhost:8000` in your browser.

### Option 2: Python / PyOpenGL Version
1. Ensure **Python 3.8** or higher is installed.
2. Install the required OpenGL dependencies:
   ```bash
   pip install PyOpenGL PyOpenGL_accelerate
   ```
3. Launch the desktop game:
   ```bash
   python "Zombie Survival.py"
   ```