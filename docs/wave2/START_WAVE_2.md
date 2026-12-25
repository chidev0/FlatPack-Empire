# Flatpack Empire · Wave 2

Build and playtest the next version of the existing browser game. I want to know whether running Åsland on an ordinary Tuesday is compelling enough that I’ll stay until closing, even without a disaster. Then let me put that same store under the pressure of the Day 54 flood.

I’m the general manager. To a couple furnishing their first apartment, this is the nicest place to spend a rainy Saturday. Through a staff door ten steps away, somebody is trying to find room for a truckload of wardrobes. I know the person on the radio. I can grab the other end of a box. The business keeps running while I help.

## What I want to experience

**A much bigger store with a memorable reveal.** Give me two floors over part of the footprint. A winding showroom of lived-in apartments and a window restaurant sit above market hall. From the landing I glimpse a vast double-height self-pick warehouse. Downstairs I can find the precise carton I saw upstairs. Behind it is a working world of receiving, reserve and damages, separated from customers. Make the escalator, lift, staff shortcuts and floor-aware tablet make distance interesting without making routine management tedious.

**People I can recognize across the store.** Wave 1 shoppers disappear, movement looks weightless and distant people lose too much detail. Give the stylized cast expressive skeletal animation, grounded feet, believable hands on carts and convincing movement under load. Let me follow one shopper from car to showroom to pickup to checkout and back to the car, changing floors and cameras without losing their identity, possessions or purpose.

**Decisions I can see.** My favorite Wave 1 moment was discovering that a great feature desk blocked the crew’s trolley. Moving it cost visibility and opened the turn. Preserve that dilemma. Give ordinary days more tradeoffs like it, from staging a LIFO delivery and quarantining damaged stock to choosing between lunch staffing and a growing checkout queue. Let me delegate or personally help. Make a promise to Dana matter tomorrow.

**A place with a point of view.** Start from the playable Wave 1 art direction. I want a distinctly Scandinavian indie game. Carry the warmth and wit of the assembly drawings into the 3D world. Try restrained Nordic graphics, tactile birch, winter light, expressive silhouettes and small signs that real people work here. Keep the contrast between intimate rooms and cool industrial scale. Find your own visual language. Avoid the glossy animated-film faces and pristine catalog finish of the generated images.

The five PNGs are optional spatial references only. Use 00-section for floor relationships, 01-store for traffic and the rest for scale, sightlines and interactions. Ignore their rendering style, character design, colors and branding. Judge the look in motion in a furnished room and a busy warehouse aisle before extending it across the store. Let the world carry more information and quiet the HUD. Keep the assembly drawings, staff memory, radio, dry humor, debt pressure and night shift.

You own the design and engineering. Use the longer FOR_CLAUDE_WAVE_2.md beside this file as a reference for the full creative wishlist, playtest findings and examples when useful. This shorter assignment takes precedence over older creative directions. Pursue the full vision. If something has to give, protect the connected store, believable people and visible consequences first. Surprise me.

## What counts as finished

Deliver a locally playable build. Both views share one running world and the seeded simulation remains headless. Show me what happened during a normal shift and a flood response using real controls. Trace a delivery to a sale, show how moving the desk changes work, and verify radio undo, clarification and promise confirmation. Capture motion or frame sequences of a shopper crossing floors, a loaded cart turning and distant people approaching. Compare performance under similar conditions before and after. Identify the actual renderer. Fix the weaknesses the evidence exposes.

Run npm run build, npm test and npm run qa:shots from browser-prototype, updating captures for the new geography. Inspect the renders and browser errors. Append launch instructions, a one-minute tour, evidence paths, results and honest gaps to the existing handoff report.

## Boundaries

Use /home/chi/IdeaProjects/FlatPackEmpire/.worktrees/browser-proto on proto/browser-2071. Wave 1 may still be untracked. Verify a recoverable local snapshot before editing. Write only inside browser-prototype/ plus the report at /home/chi/IdeaProjects/FlatPackEmpire/handoff.local/FROM_CLAUDE.md. My Java project stays entirely human-authored. Compare the protected root src/ tree against its starting state, including untracked files. No commits, merges or branch changes. Use original branding and appropriately licensed assets.
