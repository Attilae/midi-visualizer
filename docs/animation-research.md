# More expressive image instruments

Research date: November 21, 2026.

## Recommendation

Replace generic cutout movement with a small set of image-aware motion systems: surface flow, anchored elastic deformation, image-derived particles, and restrained depth/camera motion. Give each input a distinct physical or compositional role. Build one convincing photographic scene and one expressive graphic instrument before expanding the effect library.

The first demo established controls, recording, and export. Its bounded bend/rotate/pulse/ripple/float vocabulary does not provide material understanding, articulated parts, or a dense motion field. Changing the language model alone will not supply those capabilities. This diagnosis follows from the implemented design and the user's feedback; this research did not include a new rendered critique of the current animation.

The technical approaches and artistic references below are sourced. Proposed mappings, budgets, priorities, and design choices are recommendations for Visual, not measured results.

## Reference shortlist

| Reference | What it establishes | What Visual should borrow |
| --- | --- | --- |
| [Generative Image Dynamics](https://generative-dynamics.github.io/) — Google Research, CVPR 2024 | Predicts spatial motion representations from still images; demonstrates interactive dynamics in WebGL2 | Spatially varying movement, multiple response modes, and drag/release dynamics |
| [Interactive Dynamic Video](https://www.youtube.com/watch?v=4f09VdXex3A) — Abe Davis | Author demonstration of image-space physical response; underlying method learns motion modes from video | Inputs should excite dynamics rather than directly teleporting or scaling a region |
| [Cymaticish](https://www.brettbolton.net/cymaticish) — Brett Bolton | Image-driven particle structures manipulated by gestures and musical events | Distinct visual verbs, image-based fields, and meaningful relationships between hit, gesture, and result |
| [Brett Bolton's EP1](https://www.brettbolton.net/ep1) and [artist interview](https://sunhou.se/blog/brett-bolton-ep1-interview) | Describes real-time systems organised around actions such as avoiding, subdividing, and rippling | Offer a few expressive instruments rather than many undifferentiated effects |
| [Interactive Particles with Three.js](https://github.com/brunoimbrizi/interactive-particles) — Bruno Imbrizi | Image-based particles and an off-screen interaction texture | Sample the uploaded image into particles that retain a relationship to its forms and colors |
| [Mouse Flowmap Deformation](https://tympanus.net/codrops/2019/09/25/mouse-flowmap-deformation-with-ogl/) — Robin Delaporte | Browser image deformation driven by cursor position and velocity | Persistent local disturbances and motion fields, especially for water and abstract imagery |
| [3D Photography using Context-aware Layered Depth Inpainting](https://shihmengli.github.io/3D-Photo-Inpainting/) — Shih et al., CVPR 2020 | Layered depth and inpainting support new views of a photograph | Depth-aware camera motion requires preparation of occluded content |
| [Puppet-Master](https://vgg-puppetmaster.github.io/) — Oxford VGG, ICCV 2025 | Generates videos with part-level motion conditioned on image and sparse drag trajectories | AI should reason about movable parts and constraints, rather than only the whole-object boundary |
| [Adobe Puppet tools](https://helpx.adobe.com/after-effects/desktop/animate-in-after-effects/animate-with-puppet-tools/animating-puppet-tools.html) | Documents pin-based artwork deformation and controls for stiffness/overlap | Separate anchors, moving handles, and rigidity constraints |

These are references to techniques and interaction design. The research projects are not verified production APIs that can simply be added to our OpenRouter request. Existing demonstration code also needs version and reuse review before integration.

## The most relevant research finding

Generative Image Dynamics is unusually close to the product idea: image preparation creates a motion representation, then user input excites that representation. Its live WebGL2 demo explicitly uses mesh warping for speed rather than the higher-quality rendering model shown in the paper. The practical lesson is to separate expensive preparation from interactive playback. Our current vision-model JSON does not contain the dense motion data produced by that research. [Project and interactive demo](https://generative-dynamics.github.io/)

Interactive Dynamic Video reaches a related result using motion observed in a video. That is an important distinction: it does not establish that a single arbitrary photo provides all the physical information needed for realistic motion. [MIT explanation](https://news.mit.edu/2016/touching-objects-in-videos-with-interactive-dynamic-video-0802)

Puppet-Master addresses motion within an object using drag-conditioned video generation. It is a reference for part structure and offline preparation, not evidence of a low-latency browser MIDI renderer. [Project](https://vgg-puppetmaster.github.io/)

## Three artistic directions

### 1. Living photograph

Preserve the photograph's identity while making selected materials move plausibly. Water flows along its surface; clouds drift; cloth has delayed movement; the person and rocks remain stable unless a credible rig exists.

Use semantic masks, local direction fields, anchored motion handles, and a small camera displacement. Protect horizons and rigid details. A subtle, coherent scene is a better first photographic target than large displacement that exposes missing pixels.

### 2. Image as matter

Reconstruct parts of the source as image-colored grains, ribbons, lines, or fragments. Give them forces, attraction back to the image, and controlled transformation between coherent and dispersed states.

This direction can be visually dramatic without pretending to recover hidden human anatomy. A mouse stroke can repel particles; a note can launch a wave; a CC can change cohesion. Bruno Imbrizi's repository provides a relevant browser implementation reference for image particles and interaction textures. [Repository](https://github.com/brunoimbrizi/interactive-particles)

### 3. Surreal performance

Treat the source as material for deliberate transformations: contours become resonating strings, the horizon emits a wavefront, or an object opens into layered slices. Keep a clear relationship to the original image and one dominant gesture at a time.

Brett Bolton's work is useful here. Cymaticish combines image-derived fields, displaced grains, musical pulses, and gradual structural change; his EP1 assigns individual pieces distinct interaction themes. The inference for Visual is that a strong visual verb can be more expressive than several simultaneous postprocessing effects. [Cymaticish](https://www.brettbolton.net/cymaticish), [EP1](https://www.brettbolton.net/ep1)

## Concrete redesign for the seaside image

Default to Living photograph, with Image as matter available as an alternative. Proposed treatment:

| Image part | Motion system | What should remain stable |
| --- | --- | --- |
| Sea | Masked directional flow with overlapping small wave patterns and localized impulses | Horizon, shoreline boundary, and person silhouette |
| Foam | Short-lived particles or textured fragments emitted from selected shoreline pixels | Emission origins follow the shoreline, not the center of the screen |
| Clouds | Slow independent drift with low-frequency variation | Sky color and major composition |
| Jacket | Small anchored deformation with delayed return | Head, torso silhouette limits, hands, and trumpet |
| Person and trumpet | Primarily rigid; optional tiny parented motion only after clean extraction | Identity, anatomy, and instrument geometry |
| Foreground rocks | Depth layer and occlusion boundary | Rock shapes and contact with the person's feet |
| Camera | Small bounded depth-aware displacement | Stable framing and horizon |

A rigid trumpet that resonates through light or surrounding particles is more credible than a trumpet that stretches. A jacket flap needs a distinct region and anchor; a single person-shaped polygon cannot supply that rig automatically.

## Give the inputs different jobs

| Input | Proposed behavior |
| --- | --- |
| Note on | Create a localized impulse or begin a gesture; allocate independent note state |
| Velocity | Set impulse strength, particle momentum, or displacement energy |
| Pitch | Select a location, object part, or resonance mode |
| Held note | Continue supplying bounded energy, rather than freezing the region at an enlarged scale |
| Note off | Remove the driving force and let the system settle |
| CC1 | Wind/flow intensity |
| CC2 | Elasticity, damping, or particle cohesion, depending on scene type |
| CC3 | Depth/camera extent or another image-appropriate continuous control |
| Mouse movement | Apply direction and velocity to a local influence field |
| Mouse press/drag | Attract, repel, grab a handle, or guide a stroke |

The physical metaphors should be visible in the labels: “wind”, “wave energy”, “cohesion”, or “resonance” are easier to play than an unexplained “amount”. The AI can choose assignments, but the runtime must implement what those words mean.

Each action needs a distinct onset, continuation, release, and recovery. Multiple notes should coexist. Repeated hits should interact with remaining movement instead of restarting an identical loop. Longer playing should produce evolving density or structure with a bounded decay back to rest.

## Technical priorities

### A. Improve the prepared scene

Replace polygon-only extraction with masks appropriate to object boundaries. Add explicit rigid regions, fixed anchors, moving handles, material classes, depth order, and background coverage. Use better background repair where motion reveals previously hidden pixels.

A layered depth representation can support camera movement, but it does not supply an articulated 3D human or arbitrary new viewpoints. The 3D Photography project explicitly prepares hidden color/depth structure for view changes. [Project](https://shihmengli.github.io/3D-Photo-Inpainting/)

### B. Add three useful motion systems

1. **Elastic rig:** anchored control points, weighted mesh deformation, and a damped spring response. Local parts move differently; rigid areas retain their shape. Pin-based deformation is an established artwork-animation pattern. [Adobe documentation](https://helpx.adobe.com/after-effects/desktop/animate-in-after-effects/animate-with-puppet-tools/animating-puppet-tools.html)
2. **Surface flow:** a masked direction/velocity field with fading disturbances. Water and smoke need transport across the image, not only sinusoidal displacement of a rectangular plane. The flowmap example directly uses cursor position and velocity to deform an image. [Technical article](https://tympanus.net/codrops/2019/09/25/mouse-flowmap-deformation-with-ogl/)
3. **Image-derived particles:** source positions/colors, local force fields, attraction to rest positions, and gradual disintegration/reformation. Use the earlier particle reference as a technique guide, not a finished plug-in.

Start with a small number of CPU-simulated handles and GPU shader deformation. Do not begin by implementing a general fluid solver or full 3D character reconstruction. Those have much greater preparation and validation demands.

### C. Expand the AI contract

Have the model propose a motion plan containing:

- scene intention and selected artistic direction;
- region roles and material hypotheses;
- parts that must remain rigid;
- anchor and handle locations;
- proposed direction fields or control strokes;
- a compatible motion-system ID;
- bounded response parameters;
- input mappings and their artistic rationale;
- uncertainty and a fallback when a rig is unreliable.

Vision-model decisions are hypotheses. Pixel masks, depth, and dense flow require an actual extraction/generation step; listing them in JSON does not create those assets. Retain typed plans and tested runtime modules rather than executing arbitrary model-generated code.

### D. Preserve export behavior

Keep one fixed simulation timeline for preview, replay, and export. Record force/input events and initial simulation state; seed stochastic motion. If flow or particles use feedback textures, advance them with a fixed pass count per simulation step rather than once per displayed frame. GPU determinism must be evaluated; identical compressed pixels across devices are not a guarantee.

## Suggested implementation order

| Priority | Deliverable | Acceptance check |
| --- | --- | --- |
| 1 | One manually art-directed seaside scene with clean masks and material-specific motion | Ocean, clouds, and cloth are distinguishable; the person does not stretch |
| 2 | Per-note impulses, independent voices, release, and settling | Slow/fast/soft/hard playing produces visibly different phrases |
| 3 | A second image rendered as an expressive particle instrument | The source remains recognizable; scattering and reassembly respond to input |
| 4 | AI selects between the validated systems and proposes editable rigs | New images receive compatible plans; uncertain regions remain stable or ask for correction |
| 5 | Dedicated segmentation, repair, and optional learned motion preparation | Repeatable gains on unseen photos, illustrations, and graphic art |

Prove the motion with prepared masks first. That isolates animation quality from extraction quality. Then automate preparation. A broad model benchmark before a convincing art-directed target risks spending API credits without improving the instrument.

Evaluate the same 15-second performance in each version: a few soft notes, a chord, rapid repeated notes, a sustained gesture, a continuous controller sweep, and release into stillness. Judge input legibility, material credibility, retained image identity, phrase variety, and boundary artifacts. Export the same performance and compare representative timestamps. Performance targets need measurement on the user's machine rather than assumed frame rates.

## Research access and limits

Both suggested relays are installed. `xrelay search` could not run because no authenticated X cookies were available. `ytrelay` failed on DNS access to YouTube. No account settings, bookmarks, posts, or credentials were modified.

Research therefore used public author/project pages, published papers, official documentation, creator repositories, and indexed YouTube metadata. Videos listed here are viewing references; no full transcript analysis or new frame-by-frame viewing is claimed. The YouTube reference for Brett Bolton is [Building Musical Instruments from Visuals](https://www.youtube.com/watch?v=2lDtPg-fwLY), published by Notch; it explores tightly connected audiovisual systems and MIDI/OSC performance.

No application code was changed for this research.
