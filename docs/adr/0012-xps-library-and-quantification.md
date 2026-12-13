# 0012. XPS: a line library built from Scofield and NIST, and how elements are found and quantified

- Status: Accepted
- Date: 2026-12-13

## Context

XPS answers two questions. A survey asks which elements are on the surface and how much of each;
a narrow region of one line asks which chemical states it holds. Both need reference data: where
each core level lies, how strongly each element answers the X-rays, and where each chemical state
lies.

The numbers have to be trustworthy and free to use in a paid site. Vendor sensitivity tables
(PHI, Thermo, Kratos) may not be redistributed. Open XPS programs ship libraries, but under
licences that do not allow a closed, paid service (KherveFitting, for example, is GPL or a
commercial licence). Binding energies remembered from papers are not a source.

An insulator also charges under the X-rays, and every peak moves by the same few eV. Without a
correction neither the elements nor the states can be read.

## Decision

**Sensitivity factors** are Scofield's photoionization cross sections (J. H. Scofield, J.
Electron Spectrosc. Relat. Phenom. 8 (1976) 129), the basis most XPS software uses, computed per
atom with xraylib (BSD licence; T. Schoonjans et al., Spectrochim. Acta B 66 (2011) 776) at
Al Kα and Mg Kα and divided by that of C 1s. They reproduce the published values: O 1s 2.93,
F 1s 4.43, Fe 2p 16.42, Ti 2p 7.91.

**Binding energies** are statistics of the NIST X-ray Photoelectron Spectroscopy Database
(SRD 20): for each line the median of its entries and the 5th to 95th percentiles, the range most
compounds fall in. A spin-orbit splitting is the median difference of the two components measured
in the same paper on the same compound. A line whose median lies far from its absorption edge is
mislabelled in the database and dropped. C 1s is fixed at 284.8 eV, the charge reference.

**Chemical states** are the medians of each simple formula with at least three entries for the
main line of its element, with the other component of each doublet added at the splitting. The
groups of carbon and oxygen (C–C, C–O, O–C=O, carbonate; metal oxide, SiO2, organic C–O ...) are
not formulas, so they come from Thermo Fisher's published XPS tables.

Only these statistics are stored, each file names its sources, and `scripts/build_xps_library.py`
builds both files again.

**Charge correction** moves adventitious carbon to 284.8 eV: the tallest peak between 279 and
296 eV, or a position typed by the user, which a region without C 1s needs.

**Finding elements.** The tallest peak nothing explains yet goes to an element with a line whose
range holds it, only if that element's strongest line is seen and at least half the lines it
should show are found; the element showing the most of its lines, then the most often measured,
wins. Its other lines, doublet partners and Auger peak are then explained.

**Atomic percent** is the area above a Shirley background in a window around each element's
usual line, divided by its cross section times (KE / KE of C 1s)^x, normalised. The exponent x
(0.6 by default) stands for the escape depth and the analyser transmission together, and can be
set to the instrument's.

**Regions** are fitted with Gaussian-Lorentzian product components (GL(30) by default) above a
Shirley background, started at the peaks found and at the humps the fit leaves, or where the user
types. Each component is offered the nearest states, those of the region's element first.

## Consequences

- No vendor table and no copyleft code is in the product, and every number can be traced.
- Atomic percentages from Scofield factors with one exponent are good for comparing samples on
  one instrument, within a few percent; the page says so, and the user can type the elements and
  the exponent. Instrument-specific factors and transmission functions are not supported.
- A median from many compounds is a typical position, not a reference standard: a state offered
  for a component is a candidate. The page says that a position alone does not prove a state.
- Doublet components are fitted freely, without fixing their splitting and area ratio, and
  asymmetric metal lines are fitted with symmetric shapes. Both can be added later without
  changing the library.
- Satellites and loss features are not named; when they stand out as peaks, the survey lists
  them as not explained.
- Without a charge correction, peaks lie outside their ranges and elements may be missed; the
  strongest-line rule keeps them from being given to the wrong element (Ti 2p moved by 2.3 eV is
  left unnamed rather than read as Ru 3p).
