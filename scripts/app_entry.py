"""Entry point PyInstaller freezes into Pitcom.app."""
import multiprocessing

from pitwall.desktop import main

if __name__ == "__main__":
    multiprocessing.freeze_support()
    main()
