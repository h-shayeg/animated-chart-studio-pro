# 0015. NMR: first-order multiplets by peeling couplings, integrals against one signal, and JCAMP-DX

- Status: Accepted
- Date: 2026-12-14

## Context

A chemist reading a ¹H spectrum wants the shift of each signal, its multiplicity and couplings,
how many protons it holds, which signals are the solvent's, and the line a journal prints:
"δ 7.64 (d, J = 16.0 Hz, 1H)". Groups measuring liquid products (CO₂ reduction among them) also
need concentrations against an internal standard such as DMSO.

Spectra reach users already processed by TopSpin, MestReNova or Delta. They export them as
JCAMP-DX, the IUPAC exchange format, often compressed, or as TopSpin's `totxt` text. They are
usually 32k to 64k points, more than the old row limit of 50 000.

Full spin simulation (second-order spectra, AB and ABX systems) needs the spin system as input
and a fit; that is the work of programs built for it.

## Decision

- **Files**: a JCAMP-DX reader (XYDATA with AFFN and ASDF compression, XYPOINTS, PEAK TABLE, and
  the first page of NMR NTUPLES) and a TopSpin `totxt` reader. NMR shifts in Hz become ppm with the
  file's frequency, which the column name carries so the page can fill it in. The row limit
  becomes 131 072.
- **Referencing**: to the solvent's residual signal (Fulmer et al. 2010, eight deuterated solvents)
  or to the standard at 0 ppm. The line nearest to where the reference belongs anchors it, not the
  tallest, as the sample's lines are often taller; the multiplet of the reference (couplings to
  deuterium) is gathered and its centre is the middle of its outer lines.
- **Signals**: lines chained by gaps up to the largest coupling (20 Hz by default), integrated eight
  line widths beyond their outer lines.
- **Multiplets** are read as first order, by peeling couplings off one at a time (Hoye et al.,
  J. Org. Chem. 59 (1994) 4096), smallest first. Line heights are first unfolded into each line's
  own amplitude by non-negative least squares (overlap lifts close lines), mirror lines are averaged
  against the roof effect, and the amplitudes must be whole numbers when scaled to 2^m for m
  couplings. The pattern of the couplings found must reproduce the lines. Anything else is m.
- **Integrals** count against a typed signal and its nuclei, or against the smallest signal of the
  sample as 1, 2 or 3, whichever makes all signals nearest to whole numbers. With an internal
  standard's concentration, each signal gets the mM of its nuclei, to divide by their number.
- **What is not the sample**: the solvent, water, the standard and ¹³C satellites are marked and
  kept out of the counts and the data line.

## Consequences

- First-order spectra give the multiplets and couplings a chemist would write; the tests cover
  d, t, q, quint, sept, dd, dt, td and ddd, the DMSO-d5 quintet and overlapping signals.
- A strongly roofed pair (AB) is reported as m, and two equal singlets closer than the largest
  coupling look like a doublet; only a spectrum at another field tells them apart. The page says so.
- Integrals of ¹³C spectra taken the usual way do not follow the number of carbons; the page says
  so and the data line gives ¹³C shifts only.
- Spectra must come in processed and phased: there is no Fourier transform, phasing or 2D here.
- Concentrations are as good as the integrals: full relaxation (long delays) is the user's part.
- A JCAMP-DX reader serves the other tools as well: IR, UV-Vis and mass spectra in that format now
  open everywhere.
