#!/usr/bin/env python3

# Copyright Sierra

"""
Runs check for each code journey that has been modified.
"""

import asyncio
import os.path
import sys

BASE_PATH = os.path.realpath(os.path.join(os.path.dirname(__file__), "..", ".."))
JOURNEYS_DIR_PATHS = [
    os.path.join(os.path.join(BASE_PATH), "agents"),
]

async def main() -> int:
    file_names = sys.argv[1:]
    journey_dirs = set()
    for file_name in file_names:
        file_path = os.path.join(BASE_PATH, file_name)
        for journeys_dir_path in JOURNEYS_DIR_PATHS:
            if file_path.startswith(journeys_dir_path):
                journey_abs_dir = await find_journey_base_dir(file_path, journeys_dir_path)
                if (journey_abs_dir and os.path.isdir(journey_abs_dir)):
                    journey_dirs.add(journey_abs_dir)


    if journey_dirs:
        print(f"Checking {len(journey_dirs)} journeys…")
        for journey_dir in sorted(journey_dirs):
            exit_code = os.system(
                "&&".join(
                    [
                        f"pnpm install --dir {journey_dir} --loglevel=warn --frozen-lockfile --prefer-offline",
                        f"pnpm run --dir {journey_dir} --silent check",
                    ]
                )
            )

            if exit_code != 0:
                return 1

    return 0

# find the closest ancestor dir in the journeys dir that has a package.json file
# if we hit journeys_dir_path, or run out of ancestors, return empty string
async def find_journey_base_dir(file_path: str, journeys_dir_path: str) -> str:
    journey_candidate = os.path.join(*os.path.split(file_path)[:-1])
    while len(journey_candidate) > 0 and journey_candidate != journeys_dir_path:
        # Web bundle directories are part of a journey, they should not be
        # checked directly.
        if (os.path.exists(os.path.join(journey_candidate, "package.json")) and
            not os.path.basename(journey_candidate) == "web"):
            return journey_candidate
        journey_candidate = os.path.join(*os.path.split(journey_candidate)[:-1])
    return ""


if __name__ == "__main__":
    exit_code = asyncio.run(main())
    sys.exit(exit_code)
