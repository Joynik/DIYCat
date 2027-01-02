# DIYCat

DIYCat is a personal catalog for electronic components and DIY projects on macOS. Before you start a
build, check which parts you have, where you keep them and what you still need to buy.

For example, if your weather station needs a BME280 sensor, search for its model number. You can
check the quantity in stock, find the storage bin and add the sensor to your project.

DIYCat stores your catalog and photos on your Mac by default. You can back up to a synced folder or
[connect optional services](docs/usage.md#connect-services).

## Install on Apple Silicon

If you have a ZIP, extract it. If you have a disk image, open it. Drag `DIYCat.app` into
**Applications** and open it from there. The app includes the CLI.

For Homebrew installations, check that the cask is available and then install it.

```sh
brew info --cask joynik/tap/diycat
brew install --cask joynik/tap/diycat
```

[Installation and updates](docs/distribution.md) ·
[macOS releases](https://github.com/Joynik/DIYCat/releases)

On first launch, choose an empty folder for a new library or open an existing library. To try DIYCat
first, choose **Explore demo**. Changes in demo mode are temporary.

## Learn more

[Read the user guide and CLI documentation](docs/README.md)
