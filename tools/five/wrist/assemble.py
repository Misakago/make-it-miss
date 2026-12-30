"""Assemble a private copy of the unchanged judging rig with the wrist-calibrated controller.

Run this file from the project root. Only the input and build directories
differ from the second registration. All thirteen shared files, the 5000-byte
limit and the declaration check are inherited intact from the pinned builder.
"""
from hashlib import sha256
from importlib import util
from pathlib import Path


def builder():
    path = Path(__file__).resolve().parents[1] / 'assemble_followup.py'
    expected = '62f003ded3f734e887c96ab37e3b06a456a165b456663f16ecc5d605d37a1ab0'
    if sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError('The second registration builder changed')
    spec = util.spec_from_file_location('wrist_builder', path)
    rig = util.module_from_spec(spec)
    spec.loader.exec_module(rig)
    rig.NEXT = rig.SOURCE / 'wrist'
    rig.ROOT = rig.SOURCE / 'runs' / 'wrist-rig'
    return rig


if __name__ == '__main__':
    builder().main()
