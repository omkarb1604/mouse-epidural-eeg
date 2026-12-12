# Epidural resting-state EEG analysis in mice

[Open the interactive EEG viewer](https://omkarb1604.github.io/mouse-epidural-eeg/)

![Baseline and seizure spectrograms in left and right somatosensory cortex and auditory cortex](examples/baseline-seizure.jpg)

The upper row shows baseline activity. The lower row shows the recorded seizure across the same three cortical sites. Time runs horizontally and frequency vertically. During the seizure, higher power extends across a wider range of frequencies in all three channels. [Armstrong, Saraf, Bhatavdekar and Canal (2022)](https://pmc.ncbi.nlm.nih.gov/articles/PMC9050957/)

Open an EDF recording, select a channel, and inspect the voltage trace, Welch power spectral density and six frequency-band powers. All file processing takes place in the browser. The demo has no build step, upload endpoint, tracker or external runtime dependency.

## Run the demo

From this directory run `python3 -m http.server 8000 --bind 127.0.0.1`, then open [the local viewer](http://127.0.0.1:8000/). The same files work on GitHub Pages.

The opening synthetic signal mixes 2, 8 and 38 Hz oscillations. The 38 Hz component strengthens halfway through. To exercise the file reader, choose [the generated two-channel EDF](examples/synthetic-two-channel.edf) in the file picker. Select each channel in turn. The spectral peaks should move from 8 Hz to 38 Hz. Each sampled sine has a peak amplitude of approximately 100 µV.

## Methods and implementation

The original Canal Lab notebook reads three-channel EDF files, selects an interval at an assumed 2,000 Hz, uses SciPy Welch estimates and integrates power in six bands. This implementation reads sampling rates, units and calibration per channel from the EDF header. It accepts 16-bit EDF and continuous EDF+ files up to 256 MiB, skips annotation channels, and lets you move a shared analysis window anywhere in the recording. Choose 10, 30 or 60 seconds when available, or the full recording for files up to ten minutes long. The trace displays up to the first two seconds of the chosen interval.

- **Decoder** — `signal.js` validates record boundaries, deinterleaves the chosen channel and converts digital counts to the physical units encoded in the header.
- **Spectrum** — One-second windows (shortened for brief recordings) use per-window mean removal, a periodic Hann taper and 50% overlap. A zero-padded radix-2 FFT produces a one-sided, energy-normalized density. The spectrum chart displays the available frequencies through 100 Hz.
- **Bands** — The viewer integrates the linearly interpolated density over 0.5–4, 4–8, 8–13, 13–30, 30–55 and 65–100 Hz. The gap around 60 Hz matches the notebook's band definitions. A band extending above Nyquist is marked unavailable.
- **Presentation** — `viewer.js` connects the file picker, channel selector, plots and band-power table. `index.html` and `style.css` provide the static interface.

The displayed table reports absolute band power. The papers' relative-power results include experimental grouping and normalization. The browser demo uses trapezoidal integration and a shorter preview than the archived notebook, which used Simpson integration and a configured five-minute interval. It provides no artifact rejection, event detection or group inference.

## Research context

**Cortical oscillations after FPT.** Saraf, McGlynn, Bhatavdekar, Booth and Canal compared spectral power in adult wild-type and Fmr1 knockout mice. Electrode placement allowed the investigators to compare cortical regions. FPT reduced relative alpha power, while elevated left somatosensory relative gamma power persisted in knockout mice. See Figure 4 for the coronal and axial electrode maps and Figure 3 for treatment comparisons. [Saraf et al., ACS Chemical Neuroscience (2022)](https://pubmed.ncbi.nlm.nih.gov/36473166/#figures)

**A spontaneous seizure on EEG.** Armstrong, Saraf, Bhatavdekar and Canal recorded a spontaneous generalized seizure in an adult knockout mouse from their colony. Traces spanning the event provided electrophysiological evidence alongside the observed behavior. Figure 6 shows synchronized spikes across three channels before and after the event. [Armstrong et al., Epilepsy Research (2022)](https://pmc.ncbi.nlm.nih.gov/articles/PMC9050957/#F6)

The example recordings are synthetic. The comparison image above is from the published research.

## Time–frequency heat maps

Compare channel spectrograms side by side, each with its EDF label and a PNG download. The channel selector controls the detailed trace, spectrum and band table. Each column estimates one-sided power density from a mean-centered 256-sample periodic Tukey window (shape 0.25) with one-eighth overlap, following the archived notebook’s SciPy spectrogram settings. Short recordings use a shorter window and the FFT pads to the next power of two. The display includes DC through the highest available bin at or below 100 Hz. Colors saturate at 80 in the channel’s squared physical units per Hz. Compare colors across recordings only when their physical units match. The original notebooks used filled contours; the viewer displays the individual time–frequency bins.
