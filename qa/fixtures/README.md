# LibriSpeech test-clean-48

This archive is test data only. Echo packages contain none of these recordings.

- Source: [LibriSpeech ASR corpus, OpenSLR 12](https://www.openslr.org/12), [test-clean](https://www.openslr.org/resources/12/test-clean.tar.gz), derived from LibriVox readings.
- Attribution: Vassil Panayotov, Guoguo Chen, Daniel Povey and Sanjeev Khudanpur, “LibriSpeech: an ASR corpus based on public domain audio books”, ICASSP 2015. Original utterance, speaker and chapter IDs are retained.
- License: [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/). Changes include selection and repackaging of 48 unmodified FLAC excerpts, converting their aligned references to JSON, and adding durations and length groups. No endorsement is implied.

The 40 short utterances are the first by filename for each reader in the 2.5–5.5 s range. The eight long ones are the first eligible utterances from the first eight eligible readers (lexical order) in the 8–11 s range. The subset is deterministic and does not use recognition output to select examples. Regenerate from the full archive with `python3 -IB qa/fixtures.py test-clean.tar.gz voices`. See the pinned hashes in that script. This convenience sample cannot measure pronunciation or predict performance on noisy dialogue.

The application only receives the waveforms. The scorer reads the reference text independently after the run.
