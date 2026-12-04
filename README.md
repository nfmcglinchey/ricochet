# RICOCHET

A competitive, physics-based multiplayer arena game.

## Project Status

- Version: 0.0.1
- Stage: Prototype development
- Platform: Mobile-first HTML5
- Orientation: Portrait
- Working title: Ricochet

## Design Philosophy

- Easy to learn, difficult to master.
- Skill over randomness.
- Competition over complexity.
- Predictable physics, unpredictable opponents.
- No pay-to-win mechanics.
- Every feature must serve the core gameplay.

## Core Gameplay

Four players compete on a suspended arena. The objective
is to knock opponents off the platform using momentum,
physical collisions, projectiles, and strategic positioning.

The last player remaining wins the round.

## Controls

- Drag and release to apply directional momentum.
- Aim and fire projectiles.
- Projectile firing produces physical recoil.
- Movement and firing have independent recharge systems.
- Touchscreen and mouse support.

Final control mechanics will be determined by playtesting.

## Physics

- Momentum conservation
- Ball-to-ball collisions
- Surface friction
- Collision elasticity
- Projectile momentum transfer
- Projectile ricochets
- Recoil
- Ring-out detection
- Configurable mass and velocity
- Fixed-timestep simulation

## Match Structure

Initial configuration:

- Four competitors
- Five rounds per match
- Different arenas between rounds
- Target round duration: 20-45 seconds

Scoring:

- First eliminated: 0 points
- Second eliminated: 1 point
- Runner-up: 2 points
- Last standing: 3 points

Highest cumulative score wins the match.

## Arena System

Arenas are data-driven and independent of game logic.

Planned arenas:

- Island: Open circular platform
- Bridge: Platforms connected by narrow crossings
- Collapse: Progressively disappearing surfaces
- Cross: Four exposed arms and a contested center
- Donut: Inner and outer elimination boundaries
- Split: Moving and connecting platforms
- Bunker: Defensive barriers and ricochet opportunities
- Conveyor: Moving surfaces that influence momentum

Arena components:

- Solid surfaces
- Open edges
- Rebounding barriers
- Moving platforms
- Collapsible surfaces
- Conveyor surfaces
- Variable friction zones

## Power-Up System

One contested power-up drop per match initially.

- Visible landing indicator
- Advance warning before arrival
- Physical capsule affected by collisions
- Capsules can be displaced or knocked off the arena
- Temporary or single-use effects

Planned power-ups:

- M: Multishot
- H: Heavyweight
- R: Ricochet
- S: Shield
- B: Blast
- T: Turbo
- G: Giant

Power-ups must provide opportunities, not guaranteed wins.

## Visual Direction

- Modern minimalist design
- Strict overhead perspective
- Flat, matte surfaces
- Clean architectural geometry
- Small, distinguishable player marbles
- Short, subtle motion trails
- Minimal impact effects
- Clearly defined platform boundaries
- Uncluttered interface
- No excessive neon or glossy textures
- Target frame rate: 60 FPS or higher

## Technical Architecture

- HTML5
- CSS
- JavaScript ES modules
- Canvas 2D rendering
- Modular physics system
- Data-driven arena definitions
- Configurable gameplay parameters
- GitHub version control
- GitHub Pages prototype hosting

## Planned File Structure

    ricochet/
      index.html
      style.css
      README.md
      CHANGELOG.md
      js/
        main.js
        game.js
        physics.js
        renderer.js
        controls.js
        ai.js
        arenas.js
        powerups.js
        config.js
        scoring.js
        audio.js
      editor/
        index.html
        editor.js
      assets/
      tests/
      docs/

## Development Roadmap

### Phase 1: Core Physics

- Canvas rendering
- Player movement
- Momentum and friction
- Physical collisions
- Arena boundaries
- Ring-out detection
- Touch controls

### Phase 2: Combat

- Projectile firing
- Momentum transfer
- Recoil
- Ricochets
- Recharge mechanics

### Phase 3: Playable Prototype

- Three AI opponents
- Multiple arenas
- Round management
- Match scoring
- Power-up drops
- Restart functionality

### Phase 4: Refinement

- Physics balancing
- AI difficulty
- Visual polish
- Sound effects
- Haptic feedback
- Mobile performance optimization

### Phase 5: Arena Editor

- Graphical arena creation
- Reusable components
- Immediate playtesting
- Arena import and export
- Arena validation

### Phase 6: Multiplayer

- Authoritative game server
- Real-time synchronization
- Matchmaking
- Latency compensation
- Reconnection handling
- Anti-cheat validation

### Phase 7: Production

- Player accounts
- Rankings
- Cosmetic customization
- Community-created arenas
- Seasonal competition
- Additional game modes
- Native mobile distribution

## Development Standards

- Separate rendering from simulation.
- Separate game logic from arena data.
- Centralize configurable parameters.
- Avoid unnecessary dependencies.
- Maintain backward compatibility where practical.
- Test changes before advancing development.
- Document architectural decisions.
- Prioritize mobile performance.
- Maintain a changelog.

## Success Criteria

The prototype must be entertaining without elaborate
graphics, progression systems, or monetization.

Players should want an immediate rematch because of
competitive interactions, skill, and emergent gameplay.

## Open Design Decisions

- Final movement and firing controls
- Physics engine selection
- Projectile strength and recharge rates
- Power-up frequency and duration
- Arena dimensions
- AI behavior and difficulty
- Multiplayer technology
- Final product name

All numerical gameplay settings are provisional until
validated through playtesting.

## License

No license has been granted for reuse or distribution.
Third-party dependencies retain their respective licenses.
