# Flatpack Empire · Wave 2
## Give me a store worth getting lost in

Claude, this is Manny. I came back to this project after a long break. Seeing Åsland come to life made me want to work on it again. I want to see how far you can push a playable browser game. Take the existing Wave 1 build and **design, implement, play, critique and refine Wave 2**. Carry it through to a working build. A plan or a set of stills by itself doesn't answer the question.

Here's the fantasy. I'm the general manager of a vast Scandinavian furniture store in Port Verran. To a couple furnishing their first apartment, this is the nicest place to spend a rainy Saturday. Through a staff door ten steps away, somebody is trying to find room for a truckload of wardrobes before the next delivery arrives. I can walk through that door. I know the person on the radio. I can grab the other end of a box. While I'm helping, the rest of the business keeps running.

**Make an ordinary Tuesday here compelling enough that I want to stay until closing.** Then put that same building under the pressure of the Bay 1 flood.

### You have the creative lead

I want the whole experience below. The specific scenes, times, layout ideas and techniques describe the quality and breadth I'm after. You can find better solutions. Choose the architecture, tools, proportions, visual language, controls, pacing and order of work. Follow a good idea when you find one. Surprise me with something I didn't think to ask for that makes this particular store feel loved. If the first pass looks competent but generic, go back in.

If hard tradeoffs arise, protect the feeling of scale, the humanity and continuity of the people, and the connection between a decision and its visible consequences. Give me a coherent playable day and a working crisis in the same store. Go deep on those before adding more lore, currencies, rivals or dashboards. Preserve the ambition of the rest and tell me where the real limits were.

## Where to work

Work in `/home/chi/IdeaProjects/FlatPackEmpire/.worktrees/browser-proto` on `proto/browser-2071`. Confirm location, branch, HEAD and status. Read the local project instructions, workflow, design docs, current implementation, and the previous brief and report in `/home/chi/IdeaProjects/FlatPackEmpire/handoff.local/`. This is the new creative assignment. Use Wave 1 as the living baseline and the older documents for world, gameplay and technical context. The flat layout and old UI compositions are free to change.

- Keep my manually written Java project completely untouched. Write product changes only under `browser-prototype/**` in that worktree. The only external write is the existing handoff report `/home/chi/IdeaProjects/FlatPackEmpire/handoff.local/FROM_CLAUDE.md`. Append a clearly separated Wave 2 section so Wave 1 evidence survives. No commits, merges, branch switches or cleanup of other work.
- The Wave 1 source was untracked when this brief was prepared. Check again. Before changing it, make and verify a recoverable local snapshot of the current source, assets, scripts, tests, configs and lockfile inside the existing ignored `browser-prototype/.qa-screenshots/` area, outside anything the capture script clears. Exclude dependencies, build output and captures. Keep it out of the distributed game. Never assume Git can restore untracked files.
- Keep one live 3D world, first person and the isometric tablet, backed by the same seeded, headless simulation. Preserve the separation between simulation and browser/rendering code. Keep the game runnable locally. Use original or appropriately licensed assets and keep their provenance. No real retailer branding, catalog names or copied trade dress. Retain Åsland, Port Verran and the existing cast.
- Actually play the current build before the big changes. Take baseline shots of both modes and watch the people move. Keep what already has personality. The assembly-manual loading sequence, dry humor, radio, cream paper for promises, staff memories, quiet night shift and smooth lift into the tablet are part of what brought me back.

## Optional spatial references

Use the playable Wave 1 game as the starting point for the Scandinavian indie art direction. All mockups, old and new, are for spatial and interaction ideas only. Disregard their character styling, rendering, palette and branding. The generated images look too glossy for the game I want.

| Study | What to take from it |
| --- | --- |
| 00-section.png | Primary architectural direction. Two public levels on one side, a double-height logistics hall on the other. |
| 01-store.png | Earlier single-storey study. Borrow the footprint logic, departmental density, separate roads and exterior character. Use the section for floor count. |
| 02-showroom.png | Domestic scale, room layout, a lived-in room, people doing something together. |
| 03-warehouse.png | The reveal, long sightlines, human scale against the racks, recognizable shoppers at multiple distances. |
| 04-receiving.png | The hidden workplace, believable equipment, staging, weight and a task you can understand by watching. |

The older images still set a high bar for density, legibility, signage, cart detail and information available on demand. They squeezed everything into one shot. Let that go. The new pictures are independent spatial studies, with inevitable inconsistencies. Design one coherent floor plan yourself. Ignore stray text, impossible geometry, precise counts, inconsistent wardrobe or other image artifacts. Never paste these pictures into the world as scenery. I should be able to turn around, walk behind the camera and find an equally convincing place.

## The moment from Wave 1 that earns the sequel

In a playtest the manager radioed Kovacs to lift the birch. Four people took the job. The crew reported that the trolley couldn't swing past a feature desk. The tablet showed 1.3 metres where they needed 2.1. Moving it opened the turn to 3.8 metres while its ability to catch a shopper's eye fell from 91% to 87%. The crew had already started going round by hand. Eventually Kovacs took initiative and shut the bay down.

That's the design pattern to develop. A display can be excellent for sales and terrible for moving stock. An employee notices, adapts and tells me why. I can see the bottleneck on the floor, understand it from above and fix it either way. The exact numbers can change. Preserve the dilemma when you move the departments apart. Give Bay 1 a plausible public-facing replenishment crossing or another convincing reason for merchandising to affect its turn. Keep the loading yard secure.

Give ordinary days more situations with that quality. A beautiful promotion drains the pick face faster than replenishment can keep up. I can spare a restaurant worker to help the tills, but then I can see lunch service slow down. A customer needs a heavy box right when receiving needs the same pair of hands. Let a good decision avert a problem. Let me see the relief.

## Build the journey through Åsland

Wave 1 fits in an 84 × 64 metre shell. Aim for the *feeling* of a store several times that size. Real enlargement, turns, framed views, varying ceiling heights, acoustic changes, long perspective and glimpses of inaccessible places can all contribute. Keep walking enjoyable. A larger empty rectangle would make the game worse.

**My preferred build is two floors over part of the footprint.** Put the upstairs showroom and window restaurant above the lower retail areas. Keep the self-pick warehouse and receiving hall full height beside them, with no slab slicing through the racks. Give the showroom a genuine sense of distance from the dock. Let someone upstairs discover the same product that someone downstairs is struggling to replenish.

- From a double-height entrance, invite people up an escalator to explore. Let a repeat customer with an aisle number take a direct ground-floor route. Upstairs, lead past room sets to the restaurant, then offer a glimpse over the warehouse from a guarded landing. Descend into market hall, collect a cart, emerge into self-pick, check out and head for the car. Preserve the full warehouse reveal at ground level. Keep the upstairs glimpse tantalizing.
- Give staff a faster stair route. Provide a usable lift for people who need one, carts and occasional display moves. Keep routine bulk freight on the ground. Show riders boarding, travelling and leaving without losing identity or control. Prevent carts on unsuitable stairs. Avoid making the player endure a long mandatory ride for every incident.
- Prove the section early with a simple playable route and tablet cutaway. A floor-aware graph with vertical connections may be enough. Test two people directly above one another, including picking, dialogue range, incident reach, sound and badges. An upstairs shopper should never queue at a till through the floor. Both floors keep running while one is hidden. If the full scheme genuinely defeats navigation or readable management, try a smaller connected upper gallery before falling back to one floor. Explain any compromise and keep the revealing walk intact.

**Arrival.** Let me approach from parking past a bus stop or cart shelter, pedestrian crossing, parked cars, snow or rain, a recognizable façade, glass vestibule and sliding doors. Give arrivals, returns and departures their own rhythms. Think about where the empty carts come from and where they go. Put trucks on a different road. Show me enough of the surroundings to believe the place exists beyond its walls.

**Showroom.** Draw me down a winding, gently directed path through living rooms, kitchens, bedrooms, children's rooms, workspaces and compact apartments. Low soffits conceal the industrial shell. Give me shortcuts, recognizable landmarks and occasional views into the next room. One beautifully authored 28 m² home should make me stop walking. A made bed with a dent, paper lamp, coffee cups, dated wall calendar, a coat by the door, books, layered rugs, a toy under a chair, a fake window over the coast. Tell me who might live there. Carry that specificity through the store with variation. Give a display a price, an identity and a real effect on what people seek.

**Market hall and café.** The pace changes. Dense lighting displays, textiles, ceramics, kitchenware, plants and impulse bins give shoppers reasons to slow down, pick something up or change their basket. The restaurant has a view, trays, a lunch queue and tables where people linger. Let the bistro serve a different rhythm near the exit. A shortcut past lunch might be the fastest way to help someone.

**The reveal.** Create one walk I will want to show a friend. I leave a warm, low, furnished apartment, pass through a short compressed threshold and emerge under an enormous roof. The sound opens up. Cold daylight falls through trusses onto concrete. Numbered rack ends march into the distance. A shopper checks a scrap of paper and looks up. For the first time I understand how big this business is.

**Self-service warehouse.** Tall, stocked steel racks, varied carton lengths, missing stock, wrapped pallets, cross aisles, numbered bays, bin labels and space to turn a flatbed. A tag on a showroom desk should lead me to the exact place I can pick it up. I want to be able to navigate with signs and landmarks before I consult the minimap. Make finding an empty bin meaningful even when there are twelve units somewhere in reserve.

**Receiving, reserve and damages.** Build a distinct staff world with a yard, dock doors, trailer interiors, staging lanes, inspection, quarantine, reserve storage and replenishment routes. Give workers a back corridor, break room, lockers, staff board and a manager's office where I can run the store. Keep visiting customers out of forklift lanes. Give me enough staff shortcuts to get somewhere urgently. Seeing a familiar showroom through a small wired-glass window from the other side would be wonderful.

**Front end.** Checkouts should have recognizable lane numbers, queues with physical room, opening and closing lights, items on belts, payment, packing and an obvious path out. Returns and customer service need their own space and stock handling. Make a long line something I notice across the floor before an alert appears.

Design for three overlapping journeys. A customer wanders, a worker knows the shortcuts, and a pallet has a turning radius. Trace all three. A doorway, closed bay, movable display or one-way path must make sense to the player, routing, collision, minimap, cutaway, lighting and interactions alike. Audit old hard-coded coordinates including scenario spawns, camera bounds, lights, scripted shots, objective markers and drone paths. In particular, look at the straight-line fallback in `src/sim/walk.ts` inside the prototype. A failed route through a new partition should lead to a believable wait, detour or request for help.

## People are the highest-priority visual upgrade

I am happy with stylized characters. Photographic faces are unnecessary. I want authored, recognizable people who belong in this world, whose bodies have weight and whose intentions I can read before opening an inspector. **Improve actual skeletal animation and distant customer detail together.** Judge it in motion.

There is already a 17-bone skinned character system, procedural posing, instanced rendering and a near/far split in the prototype's `src/render/body.ts`, `pose.ts`, `people.ts`, `looks.ts` and `crowd.ts`. Inspect them. Keep the clever parts if they help. Upgrade or replace anything that limits the result. You can use better authored meshes, original or licensed rigs and clips, procedural animation, IK, blending, retargeting or a hybrid. The choice is yours.

**At conversation distance** I want to recognize Dana without a badge. Shape the hair, brows, eyes, nose, ears, hands, footwear and clothes with care. Use varied proportions, ages, skin tones, builds, coats, layers, scarves, bags, workwear and posture. Preserve a consistent design language. Give staff recognizable silhouettes, a habitual gesture or a particular way of moving. Subtle eye lines, a blink, a weight shift and a glance toward the problem will do more than a constant exaggerated smile.

**Across an aisle** I want to tell who is measuring furniture, studying a label, trying to find help, pushing a heavy cart, carrying a tray or waiting impatiently. At the far end of a warehouse, keep head shape, hair, clothing blocks, limbs, stride, accessories, cart and load readable in proportion to screen size. Keep the same person as I approach or zoom. Inspect the existing projected-size cutoff and the actual far mesh. Consider a much stronger middle tier, stable transitions, silhouette-preserving geometry and cheaper updates for small figures. Avoid faces going blank, bald heads popping into hair, floating torsos, abrupt gait resets or a fog wall hiding the problem. At tablet scale, motion, spacing and activity still need to read.

**Make contact convincing.** Feet plant as weight passes over them, stride matches ground speed, hips and shoulders counter-rotate, bodies anticipate turns and settle after stopping. Walk, hurry, stop, idle, bend, reach, sit, stand, pay and carry should flow together. Somebody lifting a long box needs to set their stance, bend, grasp, shift weight, lift and set it down. Hands meet the actual handle, shelf, scanner or carton. Cart wheels track the turn and a loaded flatbed takes space and effort. People avoid each other, yield at doors, wait for a gap and keep a little space in queues. Let pauses and gestures vary. Check ordinary speed, fast-forward, pause and resume.

**Follow one shopper.** Pick somebody identifiable in the parking lot. Follow them through the entrance, up to a room set, through a decision, back downstairs for a specific product, to the correct bin, into a queue, through payment and out to a car. Keep their clothes, companion, list, basket, selected products and story consistent. Let me switch cameras or look away and find them again. A satisfied buyer, a browser, a bistro regular and someone leaving empty-handed should have different journeys. Occasionally let me see two people debate a sofa, someone test a chair, photograph a tag, check a tape measure, struggle with a box, accept guidance or give up on a bad queue. Make behavior reflect actual needs, available stock, patience and service. A short visit is fine when it makes sense.

**Investigate disappearances, including inside the store.** One known clue is that `src/sim/shoppers.ts` continues the outside walk while `src/render/crowd.ts` skips shoppers marked outside. That explains a doorway pop. It doesn't establish the cause of every disappearance. Check spawn and removal locations, route failures, render pools (currently 256 people shared with staff), visibility, LOD changes, moving between levels and camera transitions. Instrument identities temporarily if useful. Actors can leave the simulation after a believable exit. They shouldn't vanish into thin air or get replaced while I watch. Test this on a busy Saturday as well as a quiet Tuesday.

## Give every box a history

My original Java work is about logistics. This is the chance to make the concepts visible in the browser while keeping the Java project separate. The browser already has a cargo stack, damage rolls, reserve stock, checkout queues and procurement. Connect what I can see and do to that reality.

I want to follow a delivery from the yard to a sale. A truck reverses, aligns, opens and exposes the actual load. The last pallet loaded is accessible first. A worker takes it down, inspects it, stages it and moves it to an appropriate reserve location. A damaged carton goes to quarantine and stays out of sellable stock. Someone later brings good units to the correct bin. A customer loads one onto a flatbed and eventually pays. Show me the shrinking load, forks engaging, cartons on a pallet, the newly filled shelf, then a gap where the unit was picked. Make the till and ledger agree.

Give staging finite space, believable trip time and a cost to congestion. Let a blocked turn force a detour, hand carry or a call for help. Let me inspect a delivery, prioritize a SKU, reassign a worker, move the obstacle or pitch in. Keep reserve, shelf, transit, damaged, customer-held and sold quantities consistent through cancellation, failed deliveries and abandoned baskets. Preserve fair queue order and make queue changes visible. Avoid counting an item twice when I and a worker reach it together.

I want to be a manager by choice. From the office or the floor I can delegate and watch people solve a problem. In person I can help unload, replenish, guide a shopper, open and staff a till, clean a spill, repair a scanner or isolate a leak. Pick tactile interactions appropriate to each job. A few satisfying seconds with visible feedback beat a long series of prompts. Let me safely hand a task back. Competent staff should run a routine shift without my clicking every box.

## Make Tuesday playable

Day 1 is already Tuesday. Make ordinary operation easy to start from the title screen and let me discover a pre-opening stretch. Keep the existing campaign clock, debt pressure, opening and closing logic, day report and optional night shift coherent. This is an example of a day I would love to play, with flexible timing and outcomes.

- **06:30.** Snow outside, a mostly dark store, coffee in the office, a truck at the dock. Review yesterday's gaps, assign people, bring up the lights department by department, walk a display and change something before customers arrive. Give me a way to advance quiet time.
- **Opening.** The first customers file in. Move a display to improve discovery. Watch people stop, compare, and seek the product elsewhere. Can I tell whether the move worked?
- **Lunch.** The restaurant fills. Borrowing somebody for an understaffed team should cost the team they left something. Notice how staff feel about it.
- **Afternoon.** A second delivery arrives before staging is clear. The last desk sells from a bin with stock still in reserve. I can radio a priority change, choose a substitute with the shopper, or help with the replenishment myself.
- **After work.** Lines build. Someone I promised time off asks to leave. Can I honor it by opening a lane myself? Let that be remembered tomorrow.
- **Closing.** Finish serving people already inside. See what sold, what was damaged, where customers gave up, where labor went, what promises are due, how debt is going and what should arrive next. Let me change tomorrow's order, walk the quiet building and decide whether to open the night shift.

These situations should grow from systems that respond differently to my choices. Give me room for a smooth day. Retune travel, demand, patience, staffing, task deadlines and day pacing for the larger floor plan. Wave 1 uses minute ticks and shoppers travel around 1.75 metres per tick. Check how much of a day the new route consumes. Watch for the silent failure where everyone spends their entire visit walking, misses closing or abandons a purchase.

## Keep the human stakes and the storm

Keep Day 54 directly playable. Retain the flooding bay, threatened birch, blocked trolley turn, Dock 2, checkout pressure, Pallas drones, Dana, Kovacs and MARGO. Let me watch a pool spread, reroute people, isolate water, move stock, pump out the bay and understand losses. Give the staff their own initiative and the right to object. If I intervene early versus leaving the crew to improvise, show me why the outcomes differ. A task that ends with five rescued and ten lost should tell me that clearly instead of leaving me to reconcile a third-full progress bar with an empty rack.

Keep multi-intent plain-language radio orders, undo for reversible actions, clarification for ambiguous requests and explicit confirmation for serious decisions and promises. Preserve the ability to type locally without a microphone. Dana remembers losing Fridays by text as well as the evening I helped her carry boxes. I should feel that history in who volunteers, who hesitates and what they say. Stay economical with the writing. Let me hear a coworker finish a sentence. MARGO's dry, unreliable wit is funniest in small doses.

## Give the place a distinctly Scandinavian indie identity

I want a world I recognize from a cropped screenshot. Find a visual motif and use it with restraint. Imagine them on a bin sign, shopping bag, staff patch and illustrated catalog. The opening assembly drawings could quietly reappear in training cards and on cartons. Give merchandise playful original names with practical short codes underneath. Let the fictional coastal setting show up through windows, in graphics and in the rooms the staff put together.

Use warm linen, birch, pine green, muted cobalt, mustard, terracotta, sage and graphite as a starting family. Aim for appealing stylized forms, believable scale, rounded edges that catch light, clean silhouettes and materials with a sense of touch. Let a woven throw look different from a printed box and a painted steel upright. Vary wear where people and carts actually touch things. Keep a clear hierarchy so a sign or person reads against the detail. Avoid uniform noise, overly glossy plastic, repetitive cloned rooms and harsh black creases.

Light each department for a reason. Warm, low pendants and pools of light in the showroom. Skylight bands, exposed pipes, contact shadows and restrained concrete reflections in the warehouse. Cool blue air through a raised loading door against warm inspection lights. Try low winter sun through restaurant windows, rain on the vestibule glass, snow gathering outside, a gradual change toward dusk and a night when display lamps and paper lanterns take over. Let me experience these in the build via the clock, weather or a simple way to revisit conditions. Keep faces and signs readable and the route legible. Protect the quieter moments.

Let me hear where I am before I look. Footsteps soften on rugs. A door closes and the reversing beeps recede. The café has cutlery and conversation, the warehouse has cart wheels and a longer echo, the docks have rollers and hydraulics. Keep radio speech and important cues intelligible. Give a tired player a way to reduce sound, motion and screen clutter.

## Two ways of inhabiting the same business

**On foot**, give the world most of the screen. Keep the immediate priority and a clear interaction prompt. Make the rest easy to summon, including my orders, clock, staff and finances. Use the physical environment to communicate state. A wet floor, worker pointing to an obstruction or flashing lane light can carry a lot of information. Show a face, need or thought when I look at someone. Avoid a permanent sea of pins. Reserve prominent alerts for something I can act on. Preserve keyboard and mouse clarity, comfortable motion, responsive aiming, and an unobstructed view of whatever I am moving.

**On the tablet**, keep the joyous miniature quality. I should see where people bunch up, which room is empty, which dock is busy and where there is space for a pallet. Let me pan, zoom, inspect, assign, reposition displays, see clearance versus attraction, locate a person and return to my boots without losing my place. An inspector should stay readable and clickable as the camera settles. Avoid panels covering buttons, clipped task names and subtitles colliding with placement controls.

Open the tablet on my current level. Give me an obvious floor switch, a hint of urgent activity elsewhere, and a reliable way to follow a selected person across floors. Hide the upper slab and appropriate walls when looking at ground level. Keep the double-height warehouse understandable from either level. Make it impossible to accidentally click an invisible object upstairs. Viewing another department remotely should never teleport my body. Keep time, selections, cart contents and task progress continuous through the transition.

Remove developer-facing shortcuts such as “Run hero utterance” from normal play. Teach radio orders with a contextual suggestion I can edit. Keep Dana's promise in a human conversation. Let me discover the features without a manual. Preserve quick access to the richer management actions and the existing controls where practical. Try both a small laptop viewport and a broad desktop.

## Push the browser, then measure what worked

Stay with a locally playable real-time browser build. The current Three.js, TypeScript and Vite stack is a good starting point. Feel free to rethink the rendering internals. Spend the visual budget where it changes what a person sees. Consider room and floor visibility, instancing repeated products, baked or mixed lighting, shared materials, sensible shadow ranges and screen-space character detail. In a cutaway the whole store can become visible at once. Measure that case as well as close-ups. Improve quality on capable hardware and preserve a useful lower setting. Never make people disappear to win a frame-time comparison.

Aim for smooth 60 fps at 1080p on the available desktop GPU if feasible. This is a design target. Measure a like-for-like baseline and final build, identifying the actual renderer, viewport, quality, crowd size, speed and frame-time distribution. Separate software-rendered browser results from hardware measurements. If a target is missed, profile the busy view and make a meaningful optimization pass. Tell me the tradeoffs. Don't trade away the thing we came here to test.

## Play it like a skeptical player before handing it back

Build early, look often and leave time for a serious second pass. Block out the connected journey before dressing every room. Give at least one room, one aisle and one person the full intended treatment early enough to guide the rest. Then revisit the weakest area. Keep going through implementation and verification without waiting for me to sign off on each intermediate choice.

Use ordinary controls for the player experience. Deterministic tools are useful for repeatable comparisons. Label any staged evidence. These are the questions I will be asking when I open the game.

1. **Can I find my way with the HUD quiet?** Walk from outside to the upstairs apartment, descend into market hall, find the exact desk carton, visit receiving through a staff route and get back to checkout. Try the lift and the shortcut. Look behind the best camera angles.
2. **Do I believe these people?** Follow a shopper from arrival to departure. Watch hands and wheels during a tight turn, approach distant people down a long aisle, switch floors and cameras mid-trip, and watch a crowded doorway. Look for clipping, sliding, waiting forever or vanishing.
3. **Did my work matter?** Trace a delivery and a damaged item. Move a display, compare the result and intervene personally at a busy lane. Finish an ordinary shift and verify a consequence persists into tomorrow.
4. **Can I still save Bay 1?** Try a prompt response and a delayed one. Exercise a spoken-style multi-order via text, an ambiguous request, undo, a consequential confirmation and Dana's promise. Confirm the desk, flood, staff agency and final account still fit together in the new building.
5. **Does it hold up in motion?** Inspect actual rendered stills and short moving sequences, or tightly spaced frame strips if recording is unavailable. Include the same person near, mid-distance and far, a cart turn, the showroom-to-warehouse transition, a pallet transfer, the tablet cutaway on each level and one busy view with the real HUD. Fix what looks wrong, then recapture. A pretty static shot can't prove a walk cycle.

Run the real build, type checks, tests and Chromium visual checks. Adapt the existing capture script to the new geography. Keep regression tests focused on consequential risks such as routing, goods conservation, person continuity and existing order semantics. Check for console and WebGL errors. Store evidence in a distinct Wave 2 subfolder of `browser-prototype/.qa-screenshots/`. Check both tracked and untracked changes and confirm the protected Java paths remain untouched.

Append a concise handoff with the launch command, a 60-second “show me the magic” route, a longer Tuesday playtest, where to find the before/after evidence, measured performance, actual check results, remaining rough edges and what is simulated versus suggested visually. Tell me one thing you tried that failed and what you chose instead, if applicable. Be candid about anything you couldn't verify.

When you think you're finished, take one more walk from the restaurant to receiving without opening a menu. What did you notice about the people who work here? What did you want to do next? Use that answer to make one last improvement.
