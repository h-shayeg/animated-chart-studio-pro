# 0009. FTIR: absorbance, the rubberband baseline and functional groups as ranked candidates

- Status: Accepted
- Date: 2026-12-12

## Context

FTIR is the first paid tool built on the shared spectrum engine
([ADR 0008](0008-shared-spectrum-engine.md)). Three questions were open.

- **Which unit to work in.** Instruments write percent transmittance, transmittance from 0 to 1,
  or absorbance. Peak heights only follow the amount of what absorbs in absorbance
  (the Beer–Lambert law), and in transmittance bands point down.
- **Which baseline.** Infrared backgrounds slope and bend (scattering in KBr pellets, the depth
  of an ATR crystal), but they lie under the bands everywhere.
- **What to name.** XRD and Raman name materials by matching a library of reference patterns.
  Doing the same for infrared needs a library of whole reference spectra; the open ones are
  small or may not be copied into a product. What an analyst reads first is the functional
  groups, and for catalysts, the species on the surface. But group ranges overlap: a band at
  1050 cm⁻¹ can be an alcohol's C–O, an ester's O–C–C or a phosphate.

## Decision

- The data is turned into absorbance, `A = −log10(T)`, before anything else, and every step
  after that works in absorbance. A point that let no light through is read as an absorbance of
  4 and counted, so the page can say so. The result says which unit the data came in, so it can
  be shown again in that unit, also when it is opened from saved work.
- The default baseline is the rubberband: the lower edge of the convex hull of the spectrum. It
  needs no setting and never cuts into a band. arPLS stays available for curved backgrounds.
- Bands are named by **functional groups, as ranked candidates**, from a table of 50 groups
  (`data/ftir_groups.json`) edited by hand: each with its bond, its range, its usual strength and
  shape (sharp, medium, broad or very broad), its kind (organic, inorganic, surface species or
  the air), and its name in English and Persian. A band is offered every group whose range holds
  it, or lies within a margin of it; they are ranked by how well the band's width fits the
  group's shape, then by how far outside the range the band is, then by how narrow the range is.
  At most four are kept. The page shows the first as the likely group and the others as
  alternatives, and says that a group is confirmed by its other bands.
- The groups come with the analysis, in one call. The shared workspace's second identification
  step became optional for this.
- The CO₂ of the air has its own groups, so its bands are named and the page can warn that the
  background was not fully subtracted.

## Consequences

- A user gets an answer for any infrared spectrum, not only for compounds in a library, and the
  answer says how sure it is: one group or several candidates.
- Width matters: the very broad O–H of an acid no longer comes first for a sharp C–H band in the
  same range. It also means a band that is unusually wide or narrow can be ranked wrongly; the
  other candidates stay on screen for that.
- The table is part of the code. A group is added or a range corrected by editing the JSON, and
  tests check every entry (a unique id, a Persian name, a range in order); the shapes and kinds
  are checked whenever the table is read.
- Matching whole reference spectra can be added later, as a second step, if a library is found
  whose terms allow it.
