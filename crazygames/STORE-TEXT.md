# Dustline: CrazyGames submission text

## Title
Dustline

## Short description (one line)
Drive a salvage truck across a sunbaked wasteland, grab scrap with your crane, rescue cats and outsmart a very polite AI that closed every road.

## Description
Dustline is a cozy open-world truck adventure. A friendly but overly tidy city AI called MAPLE has sealed every road with walls, lasers, floods and fallen trees. Your old salvage truck, the Mule, is the only way through.

Drive the open roads of five regions: Dustbowl Flats, Turbine Ridge, the Lowmarsh, Frostline Pass and the Rift. Use your truck's crane to grab scrap, batteries, wire, tyres and odd treasures, then pack them into the truck bed like a puzzle. Sell your haul or deliver it to the towns that need it. Use the bolts you earn to upgrade the engine, tyres, fuel tank, bed, crane and armour.

Build gadgets to get past every roadblock: a saw to cut fallen trees, a snorkel for deep water, a snow plough for blocked passes and a signal jammer to slip past laser walls and Warden drones. Power up the five relays, collect the five Override Keys and drive into the heart of the Spire to have a word with the machine.

Along the way, rebuild Pebble Creek one project at a time, give hitchhikers a lift, take on delivery requests and find all nine cats hiding around the world. Every cat you adopt rides with you and gives your truck a perk.

### Features
- A large open world with five regions, day and night, and lots of small surprises
- Crane pickups and puzzle-style cargo packing (stack, rotate, mind the fragile stuff)
- 6 truck upgrades, 8 gadgets and 9 paint jobs
- 9 cats to find and adopt, each with its own perk
- 6 town projects that earn bolts while you drive
- 20 achievements, random roadside events, hitchhikers and delivery jobs
- Arrows and icons show you where to go, so there's no wall of text to read
- Progress saves automatically and syncs to your CrazyGames account

## Controls

### Keyboard and mouse
- W / S or Up / Down arrow: drive forward / brake and reverse
- A / D or Left / Right arrow: steer
- Space: handbrake
- E: use the crane / interact (garage, deliveries, people)
- F (hold): use a gadget (saw, plough, ...)
- Tab: truck bed (drag cargo to arrange it; R or right-click rotates)
- M: map
- L: logbook
- O: settings
- C: camera distance
- H: horn
- R: rescue (flip the truck back over, get unstuck, or get towed when the tank is empty)
- Drag the mouse: look around; mouse wheel: zoom

### Mobile and tablet
- Left joystick: steer and drive
- Big orange button: crane / interact (it shows what it will do)
- Saw button (hold): use a gadget
- Brake button: handbrake
- Horn button: honk
- Buttons on the left: truck bed, map, camera, rescue

## Submission settings to pick
- Progress Save: **Yes, using the Data Module from the CrazyGames SDK.** The game saves only through the data module on CrazyGames, so this toggle must be on.
- Orientation: landscape (portrait also works)
- Mobile support: yes (touch controls are switched on by CrazyGames' device detection)
- Age rating: PEGI 12 friendly (cartoon style, no violence or blood)
- Category suggestions: Driving, Open World, Adventure, Casual
- Tag suggestions: truck, driving, open world, crane, cats, cozy, upgrade, 3D

## Files in this folder
| File | Use |
|---|---|
| `dustline-crazygames.zip` | Game upload: one self-contained `index.html` |
| `preview-landscape-1920x1080.mp4` | Preview video, landscape 16:9 (mandatory) |
| `preview-portrait-1080x1620.mp4` | Preview video, portrait 2:3 (mandatory) |
| `cover-landscape-1920x1080.png` | Cover image 16:9 |
| `cover-portrait-800x1200.png` | Cover image 2:3 |
| `cover-square-800x800.png` | Cover image 1:1 |

Preview videos: 17 s, 30 fps, H.264 MP4, no sound, no cursor, no black bars, no promo text. The first frame of each video matches its cover, as CrazyGames recommends. The landscape video is 20 MB and the portrait one is 13 MB, both under the 50 MB limit.

Rebuild with `node tools/build-crazygames.mjs` (zip) and `node tools/record-trailer.mjs` (videos and covers, needs the dev server running).
