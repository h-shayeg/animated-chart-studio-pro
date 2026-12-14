# 0016. MS: isotope patterns grouped by neutrons, adducts by polarity, and mzML

- Status: Accepted
- Date: 2026-12-14

## Context

A chemist with a mass spectrum wants its peaks, the charge of each ion, and above all whether a
compound is there: its adducts at their exact m/z, with an error in ppm, and an isotope pattern
that looks like the spectrum's. Without a formula, an ion's neutral mass is often clear only when
two adducts of one molecule are seen together.

Spectra come as profile data or centroids, from high-resolution ESI instruments and from
unit-mass GC-MS. mzML is the open format msconvert and most software write; one file can hold a
whole run.

Exact isotopic fine structure (13C against 15N or 34S at M+2) needs a resolution most instruments
do not have, and full formula generation from an accurate mass is a search of its own.

## Decision

- **Isotopes** from NIST through molmass (BSD-3-Clause), built into a table by a script, with the
  electron's mass: monoisotopic m/z use the most abundant isotope of each element and count the
  electrons the charge takes away or adds.
- **Patterns** are each element's isotopes convolved for its count (by squaring) and then
  together, grouped by the number of extra neutrons with their mean mass, pruned below 10⁻¹²:
  what an instrument that does not resolve the fine structure sees.
- **Adducts** by polarity: [M+H]⁺, [M+Na]⁺, [M+K]⁺, [M+NH4]⁺, [M]⁺•, [M+2H]²⁺, [2M+H]⁺,
  [2M+Na]⁺; [M−H]⁻, [M+Cl]⁻, [M+HCOO]⁻, [M]⁻•, [M−2H]²⁻, [2M−H]⁻. One is found when the
  largest peak of its pattern lies within the tolerance; the pattern match is one minus the
  normalised absolute difference between the observed heights and the scaled expected ones.
- **Charges** from isotope spacing (1.00335/z) with room for the heavy isotopes that stand short
  of it, one missing peak allowed, and a limit on how tall one more 13C can make a peak, so that
  ions 1 Da apart do not join. Unit-resolution data is not grouped.
- **Neutral masses** from pairs of peaks that agree as two adducts of one molecule; dimers only
  beside the molecule's own ion.
- **mzML**: the MS1 spectrum with the largest total ion current; DTDs and entities are refused,
  and compressed arrays may not inflate beyond their declared length.

## Consequences

- Exact masses agree with published values to 10⁻⁶ Da, and chlorine and bromine patterns with
  their abundances; the tests check both.
- At very high resolution the fine structure splits a grouped peak; its mean mass then lies
  between the observed ones, a few ppm from each.
- The tool says whether a formula fits; it does not propose formulas for an unknown mass, which
  a later step can add with the same isotope table.
- An LC-MS run is read as its most intense scan; chromatograms and choosing a scan by time are
  not part of this step, and files larger than 10 MB do not upload.
- MS-Numpress compression is refused with a hint to convert again.
