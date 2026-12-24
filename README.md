# Meridian

A gauge cluster theme for the BMW X5 (G05) with iDrive 7. The phone's map gets most of the screen. Speed and revs sit on two glass panels in the lower corners, with range and fuel use under the speed, and oil and water temperature under the revs. Outside temperature and mileage stand on the line at the bottom. The song, the next turn and calls come and go around them.

![Seventeen seconds with Meridian: a line of light rises, parts and becomes the edges of the panels, the numbers and the map come, a short drive, and the light closes again](docs/welcome.webp)

It welcomes you when you have got in and shut the door, and says goodbye when you switch the car off. Then it shows the drive in numbers: how far, how long and, when it can be told, the fuel use.

Some things show only when they matter: a tire that loses air, an open door, the volume while you turn it, the lanes before a turn, the next speed limit, the minutes until the engine is warm.

![Meridian with a route](docs/meridian.jpg)

It runs in one car so far, an X5 xDrive40i. The pictures are from the test bench, with an invented map and invented songs.

![Six states: with a route, without one, before the phone connects, cold engine, over the limit with cruise control, on a call](docs/states.jpg)

## Into the car

You need the [MGU Store](https://github.com/robertnisipeanu/mgu-store) on the head unit, and the car has to be online. You don't need a GitHub account.

1. **Stop the theme you have now.** Open its app, stop it, and turn off its start with the car. Meridian stays off the screen as long as another theme is on it.
2. **In the car's settings, set Instrument cluster > Central display area to Map view.**
3. **Add this repository to the Store**: Sources > Add source (under Settings in older versions), type `Drake1804/meridian-cluster`, pick **Releases**.
4. **Install Meridian.** The Store brings Maps on cluster and the cluster renderer along if they are missing.
5. **Restart the head unit once, even if nothing asks for it**: Settings > Restart head unit in the Store. Connect the phone after that. Only then does CarPlay offer the map in the size of the theme. Before, it is small.
6. **Open Meridian once.** Its page says what works and what is missing.

To take it off again: **Stop theme** on its page gives you BMW's gauges back at once, and the Store removes the app.

The branch `main` works as a source too. The car then builds the app itself, which takes a few minutes, and every change to the app counts as an update, even without a new version. Try it if the Store refuses the release because the app asks for something the head unit does not have: a build in the car can leave that out.

## What its page tells you

| Line | Good | If not |
|---|---|---|
| Theme | on the cluster | It says why BMW's gauges are showing, or which other theme to stop |
| Cluster renderer | connected | Install or update Maps on cluster in the Store |
| Phone map | on the cluster, in full size | Set Map view (step 2), connect the phone, or start a route once. If the map is there but small, the line says what to do. Most often it is the restart in step 5 |
| Speed, revs | both have numbers | Without a speed the theme stays off |
| From the car | 17 of 17 kinds of values | The next line names the missing ones |
| Not seen yet | nothing is missing | Their places on the cluster stay empty |
| Song, turn, call | what is on right now | |

**Settings > QR log** shows the app's log as codes. Photos of them are enough to find out what went wrong: `kit/tools/qrlog_decode.py` turns them back into text (it needs `pip install zxing-cpp pillow`). Street names, destinations, callers and song titles are not in the log.

## Settings

| Setting | Choices, the first one is the default |
|---|---|
| Start with the car | on, off |
| Show the theme in | every drive mode, Sport only, every mode except Sport |
| Speed in | mph, km/h |
| Distance in | miles, kilometers |
| Temperature in | Fahrenheit, Celsius |
| Fuel use in | mpg, l/100 km |
| Speed shown | as BMW shows it, true speed |
| Clock | 12-hour, 24-hour |
| Phone map | on, off |
| Turn card | on, off |
| Rev limit while the oil is cold | on, off |
| Room for BMW's messages | on, off |
| Fuel tank | 83 liters, or any size from 35 to 90 |

The way to a turn is in the unit you chose for distances, whatever the phone counts in. A speed limit stays the number on the sign. The date has the day before the month once all four units are metric.

## Another car

Meridian is made for one car, an X5 xDrive40i with a gasoline engine. Nobody has seen it in another one yet. If you try it in yours:

- **Set the size of your fuel tank** in the settings, in liters (a US gallon is 3.8 liters). The car sends only how many liters are left. The line under the range counts from this size, and the range turns amber below 13% of it.
- **The rev counter's red part starts at 6,500**, and the colors of the oil and water temperature fit this engine. None of that is a setting, and for a diesel the red part starts too late. The numbers are `FREE`, `OIL` and `WATER` in [model.js](apps/meridian_cluster/model.js).
- **Try it parked first**, and check that BMW's warning lamps still show.

Something is wrong, or it works in your car? Open an [issue](https://github.com/Drake1804/meridian-cluster/issues) with the model, the year and what Meridian's page says. Before you add a photo, look for street names and other private things in it.

## On a computer

The bench builds the app as the Store does, runs it against a pretend car, and draws what it sends to the cluster. It needs Node 18 or newer and Python 3, nothing else.

```bash
node bench/server.js
```

Then open http://localhost:8078. The buttons choose drives, events, modes and settings.

```bash
node bench/test.js
```

Runs every check: all settings, the app's own page, a phone that comes and goes, its map in every size, calls, tires, doors, lost signals, crashes, another theme. It takes about 25 minutes. A word after it picks the checks whose name has that word. The top of the file says how to split it over several copies.

```bash
node bench/drive.js 20
```

Drives for 20 minutes and prints memory, processor load and traffic.

With `REAL_SERVICE=<program>` in front, the bench also sends everything to the car's real drawing service. The program gets the path of a socket and has to start [cluster-render](https://github.com/robertnisipeanu/idrive-apps) on it.

The car runs Node 8.16.2. `APP_NODE=<path of that node>` in front runs the app itself on it. Two more checks find code that is too new for it:

```bash
node tools/check-es2017.js
```

```bash
node tools/check-node8.js
```

A car refuses the whole app when the app asks for one name the car does not have. So one check installs it on a pretend head unit, with the Store's own installer, which it fetches from GitHub. That head unit has the names in [car-services.json](tools/car-services.json), all of them seen in cars. The same check asks Maps on cluster's own code whether it finds the size of our map in the installed app:

```bash
node tools/test-install.js
```

With the path of a package after it, it installs that package instead.

GitHub runs all of this on every push, with the app on Node 8.16.2.

## Making a release

The Store reads the release named [catalog](https://github.com/Drake1804/meridian-cluster/releases/tag/catalog). It holds the app's package, its icon, and `catalog.json`, which names the newest version.

1. Raise `version` in [app.json](apps/meridian_cluster/app.json). The Store offers an update only when it goes up.
2. Change [docs/RELEASE.md](docs/RELEASE.md) if it no longer fits. It is the text on the release's page.
3. Push to `main`.
4. On GitHub, open **Actions > Release** and press **Run workflow**. This does the same:

```bash
gh workflow run Release -R Drake1804/meridian-cluster
```

It runs every check first and uploads only if they all pass. The Store in the car then shows the update.

A published version never changes, because a car may have it already. If the app differs from what is published under its number, the run stops and asks for a higher one. To see what a run would do, without uploading anything:

```bash
node tools/publish.js --dry-run
```

## What is where

| Path | What |
|---|---|
| `apps/meridian_cluster/main.js` | the app: starts and stops the theme, its page on the central display |
| `feed.js`, `media.js`, `messages.js`, `turns.js`, `nav.js` | listen to the car: gauges, song and calls, BMW's messages, turns |
| `phonemap.js` | whether the phone's map is on the cluster, and how large its picture is |
| `start.js` | how long a start took, and what it waited for |
| `model.js` | decides what to show, in plain values |
| `theme.js`, `shaders.js`, `letters.js`, `motion.js` | draw it on the cluster |
| `light.js` | the light that welcomes and says goodbye. The cluster gets the whole movement before it begins and plays it by itself |
| `backdrop.js` | the blurred cover behind the music |
| `art/` | lettering and icons, made by `bench/bake.js` |
| `app.json` | the signals it listens to, its settings |
| `icon.png` | the app's tile in the Apps menu, 140 × 140. Made from `bench/icon.svg` by `bench/bake.js` |
| `bench/` | the test bench. Nothing of it goes into the car. `film.js` and `clip.py` make the moving picture above |
| `prototype/` | the design as a page for the browser. The bench's pretend car drives by its simulation |
| `kit/` | the MGU App Kit the app is built with. My changes are marked "Meridian" |
| `tools/` | makes and uploads a release, installs it on a pretend head unit, and checks the code for the car's Node version |
| `mgu-repo.json` | tells the Store how to build the app from the branch |

## Rules the code keeps

- It only listens. It never sends anything to the car's control units.
- BMW's warnings come first: the foot line opens for them.
- A warning about a tire or a door shows only what the car itself sends. BMW's own warning comes first and still counts.
- A value that does not come leaves its place empty. Nothing is guessed, with one exception: a car that is switched off and sends no speed shows 0.
- The phone's map is never stretched. A small picture gets a small window.
- Switched off, Meridian comes onto the cluster only when somebody has just got in and the doors are shut, once, and never while the cluster is dark. It leaves when the car says that nobody is in it, when the cluster goes dark, or after half an hour.
- The welcome and the goodbye never hold anything back: put it in gear, or BMW has something new to say, and the light is over.
- While a door is open, the cluster takes its screen back for about eight seconds and shows BMW's own gauges. No app can draw there then, so Meridian's lights play before a door opens or after it is shut.
- No speed, no renderer, too many errors or another theme on the screen: Meridian leaves, and BMW's gauges are back.
- Nothing leaves the car.

## Licenses

Meridian's own code is under GPL-3.0-or-later ([LICENSE](LICENSE)).

The drawing client, the turn reader, the kit and the picture decoders are by others and keep their own licenses. [NOTICE](apps/meridian_cluster/NOTICE) names them. The lettering is Saira and Exo 2 (SIL Open Font License).

BMW has nothing to do with this app.
