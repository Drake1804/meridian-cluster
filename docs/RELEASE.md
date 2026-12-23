A gauge cluster theme for the BMW X5 (G05) with iDrive 7. The phone's map gets most of the screen, speed and revs sit on two glass panels, with oil and water temperature under the revs. The song, the next turn and calls come and go around them.

![Meridian with a route](https://raw.githubusercontent.com/Drake1804/meridian-cluster/main/docs/meridian.jpg)

**It has not been in a car yet.** So far it has run on a test bench only, on the Node version the car has.

**New in 0.1.1:** a fix for the install. Version 0.1.0 asked the car for one name that cars don't have, so the Store would have refused it. Every release is now installed on a pretend head unit before it is published.

## Install

The car has to be online. You don't need a GitHub account.

1. **Stop any other cluster theme**, in its own app, and turn off its start with the car. Meridian stays off the screen as long as another theme is on it.
2. In the car's settings, set **Instrument cluster > Central display area** to **Map view**.
3. In the Store, open **Sources > Add source**, type `Drake1804/meridian-cluster` and pick **Releases**.
4. Install **Meridian**. The Store brings Maps on cluster and the cluster renderer along if they are missing. Restart the head unit when it asks.
5. Open Meridian once. Its page says what works and what is missing.

**Stop theme** on that page gives you BMW's gauges back at once, and the Store removes the app.

The [README](https://github.com/Drake1804/meridian-cluster#readme) explains the page, the settings and what to do when something goes wrong.

## Source

This repository is the source. The package holds no BMW code: the head unit adds BMW's part itself. Parts made by others are named in the [NOTICE](https://github.com/Drake1804/meridian-cluster/blob/main/apps/meridian_cluster/NOTICE).
