import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, EmailStr, Field, StringConstraints, model_validator

ColumnKind = Literal["numeric", "datetime", "boolean", "text"]


class ColumnInfo(BaseModel):
    name: str
    kind: ColumnKind
    missing: int


class SummaryRequest(BaseModel):
    rows: list[dict[str, Any]] = Field(min_length=1, max_length=100_000)


class NumericStats(BaseModel):
    count: int
    mean: float
    std: float | None
    min: float
    q25: float
    median: float
    q75: float
    max: float


class TopValue(BaseModel):
    value: str
    count: int


class ColumnSummary(ColumnInfo):
    unique: int
    numeric: NumericStats | None = None
    top_values: list[TopValue] = Field(default_factory=list)


class Correlation(BaseModel):
    columns: list[str]
    matrix: list[list[float | None]]


class AnalysisSummary(BaseModel):
    rows: int
    columns: list[ColumnSummary]
    correlation: Correlation | None = None


class DatasetTable(BaseModel):
    filename: str
    rows: int
    columns: list[ColumnInfo]
    data: list[dict[str, Any]]
    # The statistics of the whole table, worked out while the file is read.
    summary: AnalysisSummary | None = None


class XrdRequest(BaseModel):
    two_theta: list[float] = Field(min_length=20, max_length=200_000)
    intensity: list[float] = Field(min_length=20, max_length=200_000)
    wavelength: float = Field(default=1.5406, gt=0.1, lt=10)
    smoothing_window: int = Field(default=9, ge=0, le=201)
    baseline_method: Literal["none", "snip"] = "snip"
    baseline_window: float = Field(default=5.0, gt=0, le=60)
    min_prominence: float = Field(default=3.0, gt=0, le=100)
    min_distance: float = Field(default=0.2, ge=0, le=20)
    shape_factor: float = Field(default=0.9, gt=0, le=2)
    instrument_broadening: float = Field(default=0.0, ge=0, le=5)


class XrdPeak(BaseModel):
    position: float
    d_spacing: float
    height: float
    relative_intensity: float
    fwhm: float
    crystallite_size: float | None


class XrdResult(BaseModel):
    two_theta: list[float]
    smoothed: list[float]
    baseline: list[float]
    corrected: list[float]
    peaks: list[XrdPeak]


class IdentifyPeak(BaseModel):
    position: float = Field(gt=0, lt=180)
    relative_intensity: float = Field(ge=0, le=100)


class XrdIdentifyRequest(BaseModel):
    peaks: list[IdentifyPeak] = Field(min_length=1, max_length=200)
    wavelength: float = Field(default=1.5406, gt=0.1, lt=10)
    two_theta_min: float = Field(gt=0, lt=180)
    two_theta_max: float = Field(gt=0, lt=180)
    tolerance: float = Field(default=0.3, gt=0, le=2)


class PeakMatch(BaseModel):
    peak_index: int
    hkl: list[list[int]]
    reference_two_theta: float
    difference: float


class PhaseMatch(BaseModel):
    name: str
    formula: str
    space_group: str
    score: float
    matches: list[PeakMatch]
    missing: int


class PeakAssignment(BaseModel):
    peak_index: int
    phase_index: int
    hkl: list[list[int]]


class XrdIdentifyResult(BaseModel):
    phases: list[PhaseMatch]
    assignments: list[PeakAssignment]


class RamanRequest(BaseModel):
    shift: list[float] = Field(min_length=20, max_length=200_000)
    intensity: list[float] = Field(min_length=20, max_length=200_000)
    # The wavelength of the laser in nanometres, used for the size of carbon crystallites.
    laser_wavelength: float = Field(default=532.0, gt=200, lt=1200)
    despike: bool = False
    despike_threshold: float = Field(default=8.0, ge=3, le=50)
    smoothing_window: int = Field(default=7, ge=0, le=201)
    baseline_method: Literal["none", "arpls", "snip"] = "arpls"
    # How stiff the arPLS baseline is: the power of ten of its smoothness for a 1 cm-1 step.
    baseline_smoothness: float = Field(default=6.0, ge=1, le=10)
    # The width of the SNIP window, in cm-1.
    baseline_window: float = Field(default=150.0, gt=0, le=3000)
    min_prominence: float = Field(default=3.0, gt=0, le=100)
    min_distance: float = Field(default=8.0, ge=0, le=500)
    peak_shape: Literal["none", "lorentzian"] = "lorentzian"


class RamanPeak(BaseModel):
    position: float
    height: float
    relative_intensity: float
    fwhm: float
    area: float
    # Whether position, height and width come from fitting a band shape.
    fitted: bool


class CarbonBands(BaseModel):
    d_position: float
    g_position: float
    d_fwhm: float
    g_fwhm: float
    # The ratio of the heights and the ratio of the areas of the D and G bands.
    id_ig: float
    ad_ag: float
    # The in-plane crystallite size from the area ratio (Cançado et al., 2006), in nm.
    la: float | None
    two_d_position: float | None
    i2d_ig: float | None


class RamanResult(BaseModel):
    shift: list[float]
    despiked: list[float]
    spikes: int
    smoothed: list[float]
    baseline: list[float]
    corrected: list[float]
    fit: list[float] | None
    peaks: list[RamanPeak]
    carbon: CarbonBands | None


class RamanIdentifyPeak(BaseModel):
    position: float = Field(gt=-2000, lt=10_000)
    relative_intensity: float = Field(ge=0, le=100)


class RamanIdentifyRequest(BaseModel):
    peaks: list[RamanIdentifyPeak] = Field(min_length=1, max_length=200)
    shift_min: float = Field(gt=-2000, lt=10_000)
    shift_max: float = Field(gt=-2000, lt=10_000)
    tolerance: float = Field(default=10.0, gt=0, le=50)


class RamanBandMatch(BaseModel):
    peak_index: int
    reference_shift: float
    difference: float


class RamanMaterialMatch(BaseModel):
    name: str
    formula: str
    score: float
    matches: list[RamanBandMatch]
    missing: int


class RamanAssignment(BaseModel):
    peak_index: int
    material_index: int


class RamanIdentifyResult(BaseModel):
    materials: list[RamanMaterialMatch]
    assignments: list[RamanAssignment]


# Accounts.

# NIST SP 800-63B: at least 8 characters, long passphrases allowed, no rules about character kinds.
PASSWORD_MIN = 8
PASSWORD_MAX = 128


def _blank_to_none(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


Password = Annotated[str, Field(min_length=PASSWORD_MIN, max_length=PASSWORD_MAX)]
DisplayName = Annotated[str | None, Field(max_length=100), AfterValidator(_blank_to_none)]
AccountEmail = Annotated[EmailStr, Field(max_length=320)]
Token = Annotated[str, Field(min_length=16, max_length=200)]
LocaleCode = Literal["en", "fa"]


class RegisterRequest(BaseModel):
    email: AccountEmail
    password: Password
    display_name: DisplayName = None
    locale: LocaleCode = "fa"


class LoginRequest(BaseModel):
    email: AccountEmail
    password: Annotated[str, Field(min_length=1, max_length=PASSWORD_MAX)]


class UserOut(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str | None
    locale: LocaleCode
    role: Literal["user", "admin"]
    email_verified: bool
    created_at: datetime


class ProfileUpdate(BaseModel):
    """Only the fields that are sent change; display_name may be sent as null to clear it."""

    display_name: DisplayName = None
    locale: LocaleCode | None = None


class PasswordChange(BaseModel):
    current_password: Annotated[str, Field(min_length=1, max_length=PASSWORD_MAX)]
    new_password: Password


class MessageOut(BaseModel):
    detail: str


class EmailRequest(BaseModel):
    email: AccountEmail


class TokenRequest(BaseModel):
    token: Token


class PasswordReset(BaseModel):
    token: Token
    new_password: Password


# Plans and access.


class FeatureOut(BaseModel):
    code: str
    name_en: str
    name_fa: str


class PriceOut(BaseModel):
    id: uuid.UUID
    period_days: int
    # In the smallest unit of the currency: rials for IRR.
    amount: int
    currency: str


class PlanOut(BaseModel):
    code: str
    name_en: str
    name_fa: str
    features: list[str]
    prices: list[PriceOut]
    max_projects: int | None
    max_storage_mb: int | None


class PlansOut(BaseModel):
    plans: list[PlanOut]
    # Every feature with its names, in the order of the tabs.
    features: list[FeatureOut]
    # Whether buying is open: the card for transfers is set on the server.
    payments_open: bool
    # For how many days after a purchase its whole price is refunded on request.
    refund_days: int


class PlanSummary(BaseModel):
    code: str
    name_en: str
    name_fa: str


class AccessOut(BaseModel):
    plan: PlanSummary | None
    ends_at: datetime | None
    features: list[str]


# Payments.


class PaymentCreate(BaseModel):
    price_id: uuid.UUID


class PaymentClaim(BaseModel):
    # The last four digits of the card the money came from, to help match the deposit.
    sender_card_last4: Annotated[str | None, Field(pattern=r"^[0-9]{4}$")] = None


class CardOut(BaseModel):
    number: str
    holder: str
    bank: str | None


class PaymentOut(BaseModel):
    id: uuid.UUID
    status: Literal["pending", "paid", "failed", "canceled", "expired", "refunded"]
    # In rials. A card transfer must send exactly this.
    amount: int
    currency: str
    plan: PlanSummary
    period_days: int
    created_at: datetime
    expires_at: datetime | None
    claimed_at: datetime | None
    paid_at: datetime | None
    # Where to send the money; only while the payment is waiting.
    card: CardOut | None


class AdminPaymentOut(PaymentOut):
    user_email: str
    sender_card_last4: str | None
    reference_id: str | None


class PaymentConfirm(BaseModel):
    # The bank's tracking number of the deposit, if there is one.
    reference: Annotated[str | None, Field(max_length=64)] = None


# Saved work: projects, saved files and saved analyses.

ItemName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Description = Annotated[str | None, Field(max_length=2000), AfterValidator(_blank_to_none)]


class UsageOut(BaseModel):
    projects: int
    # The size of the saved files and analyses together, in bytes.
    storage_bytes: int
    # The limits of the plan; null means no limit.
    max_projects: int | None
    max_storage_bytes: int | None


class ProjectCreate(BaseModel):
    name: ItemName
    description: Description = None


class ProjectUpdate(BaseModel):
    """Only the fields sent are changed; a null description clears it."""

    name: ItemName | None = None
    description: Description = None


class ProjectOut(BaseModel):
    id: uuid.UUID
    name: str
    description: str | None
    created_at: datetime
    updated_at: datetime
    dataset_count: int
    analysis_count: int
    size_bytes: int


class DatasetOut(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    project_name: str
    filename: str
    size_bytes: int
    row_count: int
    has_header: bool
    columns: list[ColumnInfo]
    created_at: datetime


class SavedAnalysisOut(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    project_name: str
    # The file it was run on; null when there was none or the file has been deleted.
    dataset_id: uuid.UUID | None
    dataset_filename: str | None
    tool: str
    name: str
    size_bytes: int
    created_at: datetime
    updated_at: datetime


class SavedAnalysisDetail(SavedAnalysisOut):
    settings: dict[str, Any]
    result: dict[str, Any] | None


class ProjectDetail(ProjectOut):
    datasets: list[DatasetOut]
    analyses: list[SavedAnalysisOut]


class AnalysisCreate(BaseModel):
    # The code of the tool's feature: "charts", "xrd", "raman" ...
    tool: Annotated[str, Field(min_length=1, max_length=50)]
    name: ItemName
    dataset_id: uuid.UUID | None = None
    # What the page needs to show the work again. The server keeps them as they are sent.
    settings: dict[str, Any]
    result: dict[str, Any] | None = None


class AnalysisUpdate(BaseModel):
    """A new name, new work (settings with their result), or both. The result is replaced
    whenever settings are sent; leaving it out clears it."""

    name: ItemName | None = None
    settings: dict[str, Any] | None = None
    result: dict[str, Any] | None = None

    @model_validator(mode="after")
    def _result_needs_settings(self) -> AnalysisUpdate:
        if "result" in self.model_fields_set and self.settings is None:
            raise ValueError("Send the settings together with the result.")
        return self


# The admin pages.


class AdminUserRow(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str | None
    role: Literal["user", "admin"]
    is_active: bool
    email_verified: bool
    created_at: datetime
    last_login_at: datetime | None
    # The plan shown for the account now, and the end of its paid time.
    plan: str | None
    ends_at: datetime | None


class AdminUserPage(BaseModel):
    items: list[AdminUserRow]
    # How many accounts match, for the page numbers.
    total: int


class AdminSubscriptionOut(BaseModel):
    id: uuid.UUID
    plan: str
    source: Literal["payment", "admin", "trial"]
    status: Literal["active", "revoked"]
    starts_at: datetime
    ends_at: datetime
    revoked_at: datetime | None
    reminded_at: datetime | None


class AuditEventOut(BaseModel):
    id: uuid.UUID
    created_at: datetime
    action: str
    # Null for the command line or the system.
    actor_email: str | None
    target_type: str | None
    target_id: str | None
    details: dict[str, Any] | None
    ip_address: str | None


class AuditPage(BaseModel):
    items: list[AuditEventOut]
    total: int


class AdminUserDetail(AdminUserRow):
    locale: Literal["fa", "en"]
    features: list[str]
    usage: UsageOut
    subscriptions: list[AdminSubscriptionOut]
    payments: list[AdminPaymentOut]
    # The latest events about this account.
    events: list[AuditEventOut]


class AdminUserUpdate(BaseModel):
    """Only the fields sent are changed."""

    role: Literal["user", "admin"] | None = None
    is_active: bool | None = None


class GrantRequest(BaseModel):
    plan: Annotated[str, Field(min_length=1, max_length=32)]
    days: Annotated[int, Field(ge=1, le=3660)]


class RevokeRequest(BaseModel):
    plan: Annotated[str, Field(min_length=1, max_length=32)]


class AdminPriceOut(BaseModel):
    period_days: int
    # In rials, and in tomans as prices are set.
    amount: int
    toman: int
    is_active: bool


class AdminPlanOut(BaseModel):
    code: str
    name_en: str
    name_fa: str
    is_public: bool
    is_active: bool
    max_projects: int | None
    max_storage_mb: int | None
    features: list[str]
    prices: list[AdminPriceOut]


class PriceSet(BaseModel):
    toman: Annotated[int, Field(gt=0, le=10_000_000_000)]


class RefundRequest(BaseModel):
    # Why the money was given back, for the audit log.
    reason: Annotated[str | None, Field(max_length=500), AfterValidator(_blank_to_none)] = None


class SellerOut(BaseModel):
    # Each is null until it is set on the server.
    name: str | None
    email: str | None
    phone: str | None
    address: str | None


class SiteOut(BaseModel):
    seller: SellerOut
    # For how many days after a purchase its whole price is refunded on request.
    refund_days: int


# FTIR ----------------------------------------------------------------------------------------


FtirYKind = Literal["transmittance_percent", "transmittance", "absorbance"]


class FtirRequest(BaseModel):
    # Wavenumbers in cm-1, in any order.
    wavenumber: list[float] = Field(min_length=20, max_length=200_000)
    intensity: list[float] = Field(min_length=20, max_length=200_000)
    # What the intensity is: transmittance in percent or as a fraction, or absorbance.
    y_kind: FtirYKind = "transmittance_percent"
    smoothing_window: int = Field(default=9, ge=0, le=201)
    baseline_method: Literal["none", "rubberband", "arpls"] = "rubberband"
    # How stiff the arPLS baseline is: the power of ten of its smoothness for a 1 cm-1 step.
    baseline_smoothness: float = Field(default=7.0, ge=1, le=10)
    min_prominence: float = Field(default=3.0, gt=0, le=100)
    # In cm-1.
    min_distance: float = Field(default=10.0, ge=0, le=500)
    # How far outside a group's range, in cm-1, a peak may lie and still be offered that group.
    tolerance: float = Field(default=10.0, ge=0, le=100)


class FtirGroup(BaseModel):
    id: str
    # The vibration: "C=O stretch".
    bond: str
    name_en: str
    name_fa: str
    # The range of the band, in cm-1.
    low: float
    high: float
    strength: Literal["strong", "medium", "weak"]
    # How wide the band usually is.
    shape: Literal["sharp", "medium", "broad", "very broad"]
    kind: Literal["organic", "inorganic", "surface", "atmosphere"]


class FtirPeak(BaseModel):
    position: float
    # Absorbance above the baseline.
    height: float
    relative_intensity: float
    fwhm: float
    # The transmittance read at the peak, in percent, when the data was transmittance.
    transmittance: float | None
    # The groups that could explain the peak, most likely first (ids in FtirResult.groups).
    groups: list[str]


class FtirResult(BaseModel):
    # What the intensity was read as, so the data can be shown again in its own unit.
    y_kind: FtirYKind
    wavenumber: list[float]
    # The data as absorbance, before smoothing.
    absorbance: list[float]
    smoothed: list[float]
    baseline: list[float]
    corrected: list[float]
    # Points whose transmittance was zero or less, read as an absorbance of 4.
    clipped: int
    peaks: list[FtirPeak]
    # Every group named by a peak, so a saved result can be shown without the library.
    groups: list[FtirGroup]


# UV-Vis ------------------------------------------------------------------------------------------

UvVisYKind = Literal[
    "absorbance", "transmittance_percent", "transmittance", "reflectance_percent", "reflectance"
]
UvVisTransition = Literal["direct", "indirect"]


class UvVisRequest(BaseModel):
    # Wavelengths in nm, in any order.
    wavelength: list[float] = Field(min_length=20, max_length=200_000)
    intensity: list[float] = Field(min_length=20, max_length=200_000)
    # What the intensity is: absorbance, transmittance or diffuse reflectance, the last two in
    # percent or as a fraction. Reflectance is turned into the Kubelka-Munk function.
    y_kind: UvVisYKind = "absorbance"
    smoothing_window: int = Field(default=7, ge=0, le=201)
    min_prominence: float = Field(default=5.0, gt=0, le=100)
    # In nm.
    min_distance: float = Field(default=10.0, ge=0, le=500)
    # The kind of transition across the band gap, which sets the power of the Tauc plot.
    transition: UvVisTransition = "direct"
    # The photon energies, in eV, between which the Tauc line is fitted; found automatically when
    # both are left out.
    fit_low: float | None = Field(default=None, gt=0, le=20)
    fit_high: float | None = Field(default=None, gt=0, le=20)
    # Beer-Lambert: the molar absorption coefficient (L mol-1 cm-1) and the path length (cm).
    # No concentration is worked out without the coefficient.
    epsilon: float | None = Field(default=None, gt=0, le=1e7)
    path_length: float = Field(default=1.0, gt=0, le=100)
    # The wavelength, in nm, at which the concentration is worked out; the tallest peak when left
    # out.
    concentration_wavelength: float | None = Field(default=None, gt=0, le=5000)

    @model_validator(mode="after")
    def check_fit_range(self) -> UvVisRequest:
        if (self.fit_low is None) != (self.fit_high is None):
            raise ValueError("Give both ends of the Tauc fit range, or neither.")
        if self.fit_low is not None and self.fit_high is not None and self.fit_low >= self.fit_high:
            raise ValueError("The Tauc fit range must start below where it ends.")
        return self


class UvVisPeak(BaseModel):
    # In nm.
    position: float
    # The photon energy of the position, in eV.
    energy: float
    # Absorbance (or the Kubelka-Munk function) at the peak.
    height: float
    relative_intensity: float
    # In nm.
    fwhm: float


class TaucFit(BaseModel):
    # The photon energies, in eV, of the first and last points of the line.
    low: float
    high: float
    points: int
    slope: float
    intercept: float
    r_squared: float
    # Where the line meets zero, in eV, and the wavelength of that energy in nm.
    band_gap: float
    edge_wavelength: float
    # Whether the range was found automatically or given.
    automatic: bool


class TaucBaseline(BaseModel):
    # A line through the absorption below the edge, and where the Tauc line meets it: the band
    # gap corrected for that absorption (Makula et al., J. Phys. Chem. Lett. 2018, 9, 6814,
    # doi:10.1021/acs.jpclett.8b02892).
    low: float
    high: float
    slope: float
    intercept: float
    band_gap: float


class TaucResult(BaseModel):
    transition: UvVisTransition
    # The power of (F h nu) in the plot: 2 for direct transitions, 1/2 for indirect ones.
    exponent: float
    # In eV, from low to high.
    energy: list[float]
    # (F h nu) to the exponent, scaled so that the largest is 1.
    values: list[float]
    fit: TaucFit | None
    baseline: TaucBaseline | None


class BeerLambert(BaseModel):
    # In nm.
    wavelength: float
    absorbance: float
    epsilon: float
    path_length: float
    # In mol L-1: c = A / (epsilon l).
    concentration: float


class UvVisResult(BaseModel):
    # What the intensity was read as, so the data can be shown again in its own unit.
    y_kind: UvVisYKind
    # What the analysis worked on: absorbance, or the Kubelka-Munk function of the reflectance.
    quantity: Literal["absorbance", "kubelka_munk"]
    wavelength: list[float]
    # The absorbance or the Kubelka-Munk function, before and after smoothing.
    values: list[float]
    smoothed: list[float]
    # Points that could not be measured: no light through, or a reflectance of 0 or below, or
    # above 100 %.
    clipped: int
    peaks: list[UvVisPeak]
    tauc: TaucResult
    beer_lambert: BeerLambert | None


# Photoluminescence --------------------------------------------------------------------------------

PlShape = Literal["gaussian", "lorentzian", "none"]
PlAxis = Literal["energy", "wavelength"]


class PlRequest(BaseModel):
    # Wavelengths in nm, in any order, and the emission measured per nanometre.
    wavelength: list[float] = Field(min_length=20, max_length=200_000)
    intensity: list[float] = Field(min_length=20, max_length=200_000)
    despike: bool = False
    despike_threshold: float = Field(default=8.0, ge=3, le=50)
    smoothing_window: int = Field(default=5, ge=0, le=201)
    # "offset" takes off the dark level of the detector, "arpls" a sloping or curved background.
    baseline_method: Literal["none", "offset", "arpls"] = "offset"
    # How stiff the arPLS baseline is: the power of ten of its smoothness for a 1 nm step.
    baseline_smoothness: float = Field(default=6.0, ge=1, le=10)
    min_prominence: float = Field(default=5.0, gt=0, le=100)
    # In nm.
    min_distance: float = Field(default=10.0, ge=0, le=500)
    # The shape of the bands fitted at the peaks, or "none" to only measure them.
    band_shape: PlShape = "gaussian"
    # The axis the bands are fitted on: photon energy, after the Jacobian conversion of the
    # intensity (Mooney and Kambhampati, J. Phys. Chem. Lett. 2013, 4, 3316), or wavelength.
    fit_axis: PlAxis = "energy"
    # The wavelength of the light that excited the sample, in nm: its scattered line and the
    # second order of the grating at twice it are named and kept out of the fit.
    excitation_wavelength: float | None = Field(default=None, gt=100, lt=3500)


class PlBand(BaseModel):
    # Where the band is, in nm and in eV.
    position: float
    energy: float
    # On the corrected spectrum, per nanometre.
    height: float
    relative_intensity: float
    # The full width at half height in nm and in eV.
    fwhm: float
    fwhm_energy: float
    # The area on the fit axis, and its share of the area of all emission bands.
    area: float
    area_percent: float
    fitted: bool
    # Light that is not emission: the scattered excitation line, or its second order.
    artifact: Literal["excitation", "second_order"] | None


class PlResult(BaseModel):
    wavelength: list[float]
    despiked: list[float]
    spikes: int
    smoothed: list[float]
    baseline: list[float]
    corrected: list[float]
    # The corrected spectrum on the energy axis, from low to high energy, per eV.
    energy: list[float]
    energy_intensity: list[float]
    fit_axis: PlAxis
    band_shape: PlShape
    # The sum of the fitted bands and each band alone, on the wavelength axis and on the energy
    # axis; empty when nothing was fitted.
    fit: list[float]
    components: list[list[float]]
    fit_energy: list[float]
    components_energy: list[list[float]]
    r_squared: float | None
    bands: list[PlBand]
    # The area under the corrected emission over wavelength, without the excitation light.
    integrated: float
    # The ranges (nm) taken as excitation light.
    excluded: list[list[float]]


# XPS ---------------------------------------------------------------------------------------------

XpsMode = Literal["survey", "region"]
XpsSource = Literal["al", "mg"]
XpsAxis = Literal["binding", "kinetic"]
XpsCharge = Literal["auto", "manual", "none"]
XpsBackground = Literal["shirley", "linear", "none"]


class XpsRequest(BaseModel):
    # Energies in eV, in any order: binding energies, or kinetic energies (see energy_axis).
    energy: list[float] = Field(min_length=20, max_length=200_000)
    intensity: list[float] = Field(min_length=20, max_length=200_000)
    energy_axis: XpsAxis = "binding"
    # The X-ray line: Al K-alpha (1486.6 eV) or Mg K-alpha (1253.6 eV).
    source: XpsSource = "al"
    # A survey (wide scan: elements and atomic percent) or a region (narrow scan of one line:
    # its components and their chemical states).
    mode: XpsMode = "survey"
    # "auto" moves the C 1s peak found in the data to 284.8 eV; "manual" moves the C 1s position
    # given in c1s_measured there; "none" keeps the energies as measured.
    charge_reference: XpsCharge = "auto"
    c1s_measured: float | None = Field(default=None, gt=270, lt=310)
    smoothing_window: int = Field(default=5, ge=0, le=201)
    background: XpsBackground = "shirley"
    # In percent of the tallest peak.
    min_prominence: float = Field(default=2.0, gt=0, le=100)
    # Survey: how far (eV) outside the usual range of a line a peak may lie and still be it.
    tolerance: float = Field(default=1.0, ge=0, le=5)
    # Survey: the elements to quantify, by symbol, in place of those found in the data.
    elements: list[str] | None = Field(default=None, max_length=30)
    # Survey: the power of the kinetic energy in each sensitivity (escape depth and analyser
    # transmission together); 0 uses Scofield's cross sections as they are.
    ke_exponent: float = Field(default=0.6, ge=0, le=1.5)
    # Region: the Lorentzian share, in percent, of the Gaussian-Lorentzian product line shape
    # (GL(30) in CasaXPS terms).
    lorentzian_percent: float = Field(default=30.0, ge=0, le=100)
    # Region: where to start the components, in eV after the charge correction; when not given
    # they are found in the data, shoulders included.
    positions: list[float] | None = Field(default=None, min_length=1, max_length=12)
    # Region: how far (eV) outside the range of a chemical state a component may lie and still
    # be offered that state.
    state_tolerance: float = Field(default=0.5, ge=0, le=3)


class XpsLineMatch(BaseModel):
    # "2p", and its main component "2p3/2".
    line: str
    main: str
    # The usual binding energy of the main component, from the library.
    be: float
    # Where the peak of this line was found, after the charge correction; none when not seen.
    observed: float | None


class XpsElement(BaseModel):
    symbol: str
    # The line the element was quantified with.
    line: str
    main: str
    # Scofield's cross section relative to C 1s, and the sensitivity used: it times the kinetic
    # energy (relative to that of C 1s) to the power ke_exponent.
    rsf: float
    sensitivity: float
    # The range of binding energies integrated, and the area above its background there.
    window: list[float]
    area: float
    atomic_percent: float
    # The background under the window, as [binding energy, intensity] pairs.
    background: list[list[float]]
    lines: list[XpsLineMatch]
    # False when the element was asked for rather than found.
    found: bool
    # Elements whose windows overlap this one: their areas are not apart.
    overlaps: list[str]


class XpsPeak(BaseModel):
    position: float
    height: float
    fwhm: float
    # "O 1s", "Ti 2p3/2", "O KLL"; none when no line of the elements found explains it.
    label: str | None


class XpsState(BaseModel):
    element: str
    # The component of the line: "2p3/2".
    line: str
    # A formula ("TiO2"), the element itself ("Ti"), or a group ("C-O, C-N").
    label: str
    kind: Literal["element", "compound", "group"]
    be: float
    low: float
    high: float
    # How far the component lies from the state, in eV.
    delta: float


class XpsComponent(BaseModel):
    center: float
    height: float
    fwhm: float
    area: float
    area_percent: float
    # The chemical states that could explain it, the closest first.
    states: list[XpsState]


class XpsResult(BaseModel):
    mode: XpsMode
    source: XpsSource
    photon_energy: float
    # Binding energies after the charge correction, from low to high, and the counts.
    energy: list[float]
    intensity: list[float]
    smoothed: list[float]
    # Survey: the baseline under which peaks are looked for. Region: the chosen background.
    background: list[float]
    charge_reference: XpsCharge
    # Where C 1s was before the correction, and the shift added to every binding energy.
    c1s_position: float | None
    shift: float
    # Survey.
    peaks: list[XpsPeak]
    elements: list[XpsElement]
    ke_exponent: float
    # Region: the envelope and each component, on top of the background; empty for a survey.
    fit: list[float]
    components: list[list[float]]
    bands: list[XpsComponent]
    r_squared: float | None
    lorentzian_percent: float
    # Region: the core level it is of, as "Ti 2p"; none when no line of the library holds it.
    region: str | None


# EDS ---------------------------------------------------------------------------------------------

EdsUnit = Literal["kev", "ev"]
EdsFamily = Literal["K", "L", "M"]


class EdsRequest(BaseModel):
    # Energies of the channels, in any order, in keV (or eV, see energy_unit), and their counts.
    energy: list[float] = Field(min_length=50, max_length=100_000)
    counts: list[float] = Field(min_length=50, max_length=100_000)
    energy_unit: EdsUnit = "kev"
    # The accelerating voltage of the beam, kV: it decides which lines are excited, and how much.
    beam_energy: float = Field(default=15.0, ge=1, le=40)
    # The detector's FWHM at Mn K-alpha (5.899 keV), eV.
    resolution: float = Field(default=130.0, ge=40, le=300)
    # The angle between the specimen surface and the detector, degrees.
    takeoff_angle: float = Field(default=35.0, ge=5, le=90)
    smoothing_window: int = Field(default=5, ge=0, le=101)
    # In percent of the tallest peak.
    min_prominence: float = Field(default=1.0, gt=0, le=100)
    # How far (eV) a peak may lie from a line and still be it: calibration drift.
    tolerance: float = Field(default=30.0, ge=0, le=200)
    # The elements to quantify, by symbol, in place of those found in the spectrum.
    elements: list[str] | None = Field(default=None, max_length=30)
    # Correct the energy calibration (offset and gain) and the resolution from the spectrum's own
    # strong lines before the analysis.
    calibrate: bool = True


class EdsElement(BaseModel):
    symbol: str
    # The family it is quantified with, its strongest line and that line's energy (keV).
    family: EdsFamily
    line: str
    energy: float
    # Net counts of the family, and their standard deviation from counting statistics.
    counts: float
    error: float
    # Beam energy over the edge of the family, and the absorption correction f(chi), 0 to 1.
    overvoltage: float
    absorption: float
    weight_percent: float
    atomic_percent: float
    # One standard deviation of the atomic percent, from counting statistics only.
    atomic_error: float
    # Net counts above three standard deviations of the background under the line.
    detected: bool
    # False when the element was asked for rather than found.
    found: bool
    # The element's fitted lines, all families, on top of the background.
    curve: list[float]


class EdsPeak(BaseModel):
    energy: float
    height: float
    fwhm: float
    # "Cu K-alpha1", "Escape of Cu K-alpha1", "Sum of Cu K-alpha1" (with Greek letters); none
    # when no line explains it.
    label: str | None
    # An escape or sum peak of the detector, not an element.
    artifact: bool


class EdsResult(BaseModel):
    # Energies in keV, rising, as analysed.
    energy: list[float]
    counts: list[float]
    smoothed: list[float]
    background: list[float]
    # The background with every element's lines.
    fit: list[float]
    r_squared: float | None
    peaks: list[EdsPeak]
    elements: list[EdsElement]
    beam_energy: float
    # The resolution used (eV at Mn K-alpha): the one given, or the one the lines fit best.
    resolution: float
    takeoff_angle: float
    # The calibration correction applied: true energy = offset (eV) / 1000 + gain x energy.
    energy_offset: float
    energy_gain: float
    calibrated: bool


# XAS ---------------------------------------------------------------------------------------------

XasUnit = Literal["ev", "kev"]


class XasRequest(BaseModel):
    # Energies, in any order, in eV (or keV, see energy_unit), and the absorption mu(E): ln(I0/I)
    # in transmission or I_f/I0 in fluorescence.
    energy: list[float] = Field(min_length=30, max_length=50_000)
    mu: list[float] = Field(min_length=30, max_length=50_000)
    energy_unit: XasUnit = "ev"
    # The edge energy (eV); when not given, where mu rises fastest.
    e0: float | None = Field(default=None, gt=0, lt=150_000)
    # The pre-edge line is fitted from pre1 to pre2 and the post-edge curve from norm1 to norm2,
    # all in eV from E0; an empty norm2 runs to the end of the data.
    pre1: float = Field(default=-150.0, ge=-1000, lt=0)
    pre2: float = Field(default=-30.0, ge=-500, lt=0)
    norm1: float = Field(default=100.0, gt=0, le=2000)
    norm2: float | None = Field(default=None, gt=0, le=5000)
    # The order of the post-edge polynomial; empty chooses it from the range (0 to 2).
    normalization_order: int | None = Field(default=None, ge=0, le=3)
    # AUTOBK: the background may not hold structure beyond rbkg (Å).
    rbkg: float = Field(default=1.0, ge=0.5, le=3.0)
    # The Fourier transform: chi(k) times k^kweight, in a Hanning window from kmin to kmax (Å^-1)
    # with sills dk wide; an empty kmax runs to the end of the data.
    kweight: int = Field(default=2, ge=0, le=3)
    kmin: float = Field(default=2.0, ge=0, le=20)
    kmax: float | None = Field(default=None, gt=0, le=25)
    dk: float = Field(default=1.0, ge=0, le=5)


class XasEdge(BaseModel):
    element: str
    # "K", "L3" ...
    edge: str
    # The edge of the element (eV), and how far E0 lies above it.
    energy: float
    shift: float


class XasPeak(BaseModel):
    # Not corrected for the phase shift: bonds are usually 0.3 to 0.5 Å longer.
    r: float
    magnitude: float


class XasResult(BaseModel):
    # Energies in eV, rising, as analysed.
    energy: list[float]
    mu: list[float]
    derivative: list[float]
    pre_edge: list[float]
    post_edge: list[float]
    normalized: list[float]
    # Normalized, with the post-edge curve straightened to 1 above E0.
    flattened: list[float]
    e0: float
    # Whether E0 was found in the data rather than given.
    e0_found: bool
    edge_step: float
    # The highest point of the flattened spectrum within WHITE_LINE_RANGE above E0.
    white_line_energy: float | None
    white_line_height: float | None
    # Edges of the elements that lie near E0, the closest first.
    edges: list[XasEdge]
    pre1: float
    pre2: float
    norm1: float
    norm2: float
    normalization_order: int
    # EXAFS: whether the data reach far enough above the edge for it.
    exafs: bool
    # The AUTOBK background mu0(E) above E0, as [energy, mu0] pairs; empty without EXAFS.
    background: list[list[float]]
    k: list[float]
    chi: list[float]
    # chi(k) k^kweight, and the window of the transform.
    chi_weighted: list[float]
    window: list[float]
    r: list[float]
    chir_magnitude: list[float]
    chir_real: list[float]
    chir_imaginary: list[float]
    peaks: list[XasPeak]
    rbkg: float
    kweight: int
    kmin: float
    kmax: float
    dk: float


# NMR spectra are usually 32k or 64k points, sometimes 128k.
MAX_NMR_POINTS = 131_072

NmrNucleus = Literal["1h", "13c", "19f", "31p"]
NmrUnit = Literal["ppm", "hz"]
NmrSolvent = Literal[
    "none", "cdcl3", "acetone-d6", "dmso-d6", "c6d6", "cd3cn", "cd3od", "d2o", "cd2cl2"
]
# "standard" is the compound at 0 ppm: TMS for 1H and 13C, CFCl3 for 19F, H3PO4 for 31P.
NmrReference = Literal["solvent", "standard", "none"]
NmrBaseline = Literal["auto", "none"]
NmrSignalKind = Literal["sample", "solvent", "water", "standard", "satellite"]


class NmrRequest(BaseModel):
    # Chemical shifts in ppm (or Hz, see shift_unit), in any order, and the real spectrum as the
    # instrument's software processed it: Fourier transformed and phased.
    shift: list[float] = Field(min_length=100, max_length=MAX_NMR_POINTS)
    intensity: list[float] = Field(min_length=100, max_length=MAX_NMR_POINTS)
    nucleus: NmrNucleus = "1h"
    shift_unit: NmrUnit = "ppm"
    # The frequency of the observed nucleus (MHz): 400 for 1H on a 400 MHz magnet, 101 for 13C.
    frequency: float = Field(default=400.0, gt=1, le=1500)
    solvent: NmrSolvent = "none"
    reference: NmrReference = "solvent"
    baseline: NmrBaseline = "auto"
    # Lines closer than this (Hz) belong to one signal; it is also the largest coupling found.
    max_coupling: float = Field(default=20.0, ge=0, le=500)
    # Signals of the sample smaller than this share (%) of the largest one are left out.
    min_integral: float = Field(default=1.0, ge=0, le=50)
    # The signal at this shift (ppm) holds reference_count nuclei. Empty: the smallest signal of
    # the sample holds 1, 2 or 3, whichever makes every signal nearest a whole number.
    integral_reference: float | None = Field(default=None, ge=-1000, le=1000)
    reference_count: float = Field(default=1.0, gt=0, le=1000)
    # The concentration (mM) of the compound whose signal is the integral reference, when it is
    # an internal standard: each signal then gets the concentration of its nuclei.
    standard_concentration: float | None = Field(default=None, gt=0, le=1_000_000)


class NmrLine(BaseModel):
    # ppm, after referencing.
    shift: float
    height: float
    # Full width at half height (Hz).
    width: float
    # The index of its signal in NmrResult.signals; None for a line left out with its signal.
    signal: int | None


class NmrSignal(BaseModel):
    # The centre of the multiplet (ppm).
    shift: float
    # The integration range and the outermost lines (ppm), low before high.
    start: float
    end: float
    low: float
    high: float
    # "s", "br s", "d", "t", "q", "quint", "sext", "sept", combinations such as "dt", or "m".
    multiplicity: str
    # Hz, largest first, one for each letter of the multiplicity.
    couplings: list[float]
    lines: int
    integral: float
    # How many nuclei the integral holds, against the reference; and that number rounded.
    count: float | None
    rounded: int | None
    # mM of these nuclei (divide by their number in the molecule), with an internal standard.
    concentration: float | None
    kind: NmrSignalKind


class NmrResult(BaseModel):
    # ppm after referencing, rising; the spectrum less its baseline, and the baseline.
    shift: list[float]
    intensity: list[float]
    baseline: list[float]
    nucleus: NmrNucleus
    frequency: float
    solvent: NmrSolvent
    reference: NmrReference
    # Where the reference signal belongs (ppm), whether it was found, and what was added to every
    # shift to put it there.
    reference_expected: float | None
    reference_found: bool
    offset: float
    noise: float
    lines: list[NmrLine]
    # Highest shift first, as they are reported.
    signals: list[NmrSignal]
    # The shift of the signal the integrals are counted against, and how many nuclei it holds.
    integral_reference: float | None
    reference_count: float
    # 1, 2 or 3 when the smallest signal was taken as the reference; None when it was typed.
    auto_count: int | None
    standard_concentration: float | None
    max_coupling: float
    min_integral: float
    # The signals as a journal reports them:
    # "1H NMR (400 MHz, CDCl3) delta 7.26 (d, J = 8.4 Hz, 2H), ...".
    data_line: str


MAX_MS_POINTS = 131_072

MsPolarity = Literal["positive", "negative"]
MsMode = Literal["auto", "profile", "centroid"]
MsToleranceUnit = Literal["ppm", "da"]


class MsRequest(BaseModel):
    # m/z and intensity in any order: a profile spectrum or a list of centroids (peaks).
    mz: list[float] = Field(min_length=1, max_length=MAX_MS_POINTS)
    intensity: list[float] = Field(min_length=1, max_length=MAX_MS_POINTS)
    polarity: MsPolarity = "positive"
    # "auto" tells profile data (evenly sampled) from centroids by the spacing of the points.
    mode: MsMode = "auto"
    # How far an observed m/z may lie from the expected one: ppm, or Da for low-resolution data.
    tolerance: float = Field(default=10.0, gt=0, le=1000)
    tolerance_unit: MsToleranceUnit = "ppm"
    # Peaks below this share (%) of the base peak are left out of the list.
    min_intensity: float = Field(default=1.0, ge=0, le=100)
    max_charge: int = Field(default=3, ge=1, le=10)
    # A molecular formula such as C8H10N4O2; its adducts are looked for in the spectrum.
    formula: str | None = Field(default=None, max_length=200)


class MsPeak(BaseModel):
    mz: float
    intensity: float
    # % of the base peak.
    relative: float
    # Full width at half height (m/z) and resolution m/z / width, for profile data.
    width: float | None
    resolution: float | None
    # The charge and the index of the isotope cluster, when the peak belongs to one.
    charge: int | None
    cluster: int | None


class MsCluster(BaseModel):
    # The monoisotopic peak (the lowest of the cluster) and the spacing it shows.
    mz: float
    charge: int
    peaks: int
    intensity: float
    # A pattern of chlorine and bromine the M+2, M+4 ... peaks fit, such as "Cl2" or "BrCl".
    halogens: str | None


class MsIsotopePeak(BaseModel):
    # Expected m/z and its abundance relative to the largest peak of the pattern.
    mz: float
    relative: float
    observed_mz: float | None
    # Observed intensity relative to the observed peak that matches the largest one.
    observed_relative: float | None
    error_ppm: float | None


class MsAdduct(BaseModel):
    # "[M+H]+", "[M+Na]+", "[M-H]-", "[M]+." (radical), "[M+2H]2+", "[2M+H]+" ...
    name: str
    charge: int
    # The monoisotopic m/z of the ion.
    mz: float
    pattern: list[MsIsotopePeak]
    # Whether the largest peak of the pattern is in the spectrum, its error, and how well the
    # relative intensities match (0 to 1).
    found: bool
    error_ppm: float | None
    score: float | None
    intensity: float | None


class MsFormula(BaseModel):
    # In Hill order.
    formula: str
    monoisotopic_mass: float
    average_mass: float
    adducts: list[MsAdduct]
    # The index of the adduct found that matches best.
    best: int | None


class MsIon(BaseModel):
    name: str
    mz: float
    intensity: float


class MsNeutral(BaseModel):
    # A neutral mass that two or more peaks agree on, as different adducts of one molecule.
    mass: float
    ions: list[MsIon]


class MsResult(BaseModel):
    # The spectrum as read, by rising m/z.
    mz: list[float]
    intensity: list[float]
    mode: Literal["profile", "centroid"]
    polarity: MsPolarity
    # The smallest height a peak needs.
    floor: float
    base_mz: float
    base_intensity: float
    # Peaks above min_intensity, by rising m/z (at most the 500 most intense).
    peaks: list[MsPeak]
    # All peaks found, before the share is applied.
    found: int
    clusters: list[MsCluster]
    neutral_masses: list[MsNeutral]
    formula: MsFormula | None
    tolerance: float
    tolerance_unit: MsToleranceUnit
    min_intensity: float
    max_charge: int


MAX_THERMAL_POINTS = 131_072

ThermalMode = Literal["tga", "dsc"]
TemperatureUnit = Literal["c", "k"]
TgaMassUnit = Literal["percent", "mg"]
DscHeatFlowUnit = Literal["w_g", "mw_mg", "mw"]
# Which way endothermic peaks point on the instrument's plot: "down" when exothermic is up.
DscEndo = Literal["down", "up"]


class ThermalRequest(BaseModel):
    # A heating ramp: temperatures in any order, and the mass (TGA) or heat flow (DSC).
    temperature: list[float] = Field(min_length=20, max_length=MAX_THERMAL_POINTS)
    signal: list[float] = Field(min_length=20, max_length=MAX_THERMAL_POINTS)
    mode: ThermalMode = "tga"
    temperature_unit: TemperatureUnit = "c"
    # TGA: the mass in % of the start or in mg; the smoothing of the DTG curve (degrees); the
    # smallest mass change (% of the start) that counts as a step; and the molar mass (g/mol)
    # of the compound, to give each step's loss in g/mol.
    mass_unit: TgaMassUnit = "percent"
    smoothing: float = Field(default=5.0, gt=0, le=100)
    min_step: float = Field(default=0.5, ge=0, le=50)
    molar_mass: float | None = Field(default=None, gt=0, le=100_000)
    # DSC: the heat flow in W/g, mW/mg or mW (which needs the sample's mass in mg); the heating
    # rate (K/min); the direction of endothermic peaks; a range (in the temperature unit) around a
    # glass transition; the enthalpy of the fully crystalline material (J/g); and the smallest
    # enthalpy (J/g) a peak needs.
    heat_flow_unit: DscHeatFlowUnit = "w_g"
    sample_mass: float | None = Field(default=None, gt=0, le=100_000)
    heating_rate: float = Field(default=10.0, gt=0, le=1000)
    endo: DscEndo = "down"
    tg_start: float | None = Field(default=None, ge=-300, le=3000)
    tg_end: float | None = Field(default=None, ge=-300, le=3000)
    reference_enthalpy: float | None = Field(default=None, gt=0, le=10_000)
    min_enthalpy: float = Field(default=0.5, ge=0, le=1000)


class TgaStep(BaseModel):
    # degrees Celsius: the step's range, the extrapolated onset and end, and where it is fastest.
    start: float
    end: float
    onset: float
    endset: float
    peak: float
    # The DTG at the peak (%/degree), and the mass lost (% of the start; negative for a gain).
    rate: float
    loss: float
    loss_mg: float | None
    # With the molar mass: the loss in g/mol, and volatile species it fits, such as "2 H2O".
    molar_loss: float | None
    species: list[str]


class TgaResult(BaseModel):
    # % of the starting mass, and DTG = -d(mass)/dT in %/degree, at each temperature.
    mass: list[float]
    dtg: list[float]
    initial_mass_mg: float | None
    residue: float
    residue_mg: float | None
    residue_molar: float | None
    # Where 5 %, 10 % and 50 % of the mass is gone.
    t5: float | None
    t10: float | None
    t50: float | None
    steps: list[TgaStep]
    smoothing: float
    min_step: float
    molar_mass: float | None


class DscPeak(BaseModel):
    kind: Literal["endo", "exo"]
    # degrees Celsius.
    start: float
    end: float
    onset: float
    peak: float
    endset: float
    # W/g above the peak's baseline, and J/g: positive for endothermic, negative for exothermic.
    height: float
    enthalpy: float
    # The straight baseline under the peak, in the heat flow as plotted (W/g) at start and end.
    baseline_start: float
    baseline_end: float


class DscGlassTransition(BaseModel):
    onset: float
    midpoint: float
    endset: float
    # J/(g K): the step in heat capacity.
    delta_cp: float
    # The baselines before and after, as plotted: heat flow = slope * T + intercept.
    before_slope: float
    before_intercept: float
    after_slope: float
    after_intercept: float


class DscResult(BaseModel):
    # W/g as plotted (endothermic in the direction the request gives).
    heat_flow: list[float]
    peaks: list[DscPeak]
    glass_transition: DscGlassTransition | None
    # J/g: endothermic peaks summed, and exothermic ones below the largest endothermic peak.
    melting_enthalpy: float | None
    cold_crystallization_enthalpy: float | None
    # %, with the enthalpy of the fully crystalline material.
    crystallinity: float | None
    heating_rate: float
    sample_mass: float | None
    endo: DscEndo
    reference_enthalpy: float | None
    min_enthalpy: float


class ThermalResult(BaseModel):
    # degrees Celsius, rising.
    temperature: list[float]
    mode: ThermalMode
    temperature_unit: TemperatureUnit
    tga: TgaResult | None
    dsc: DscResult | None


# Temperature-programmed desorption and reduction (TPD and TPR) -----------------------------------

MAX_TPDR_POINTS = 131_072
MAX_TPDR_POSITIONS = 12
TpdrMode = Literal["tpr", "tpd"]
TpdrBaseline = Literal["linear", "none"]
TpdrShape = Literal["gaussian", "lorentzian"]


class TpdrRequest(BaseModel):
    # A heating ramp: temperatures in any order, and the detector's signal (a TCD in mV, or a
    # mass spectrometer's ion current), in any unit.
    temperature: list[float] = Field(min_length=20, max_length=MAX_TPDR_POINTS)
    signal: list[float] = Field(min_length=20, max_length=MAX_TPDR_POINTS)
    # TPR: a reducing gas is taken up; TPD: an adsorbed gas leaves.
    mode: TpdrMode = "tpr"
    temperature_unit: TemperatureUnit = "c"
    # K/min: turns areas over temperature into areas over time, and enters the Redhead equation.
    heating_rate: float = Field(default=10.0, gt=0, le=100)
    # The range analysed (in the temperature unit); empty ends are the ends of the curve. The
    # linear baseline joins the signal at the two ends.
    range_start: float | None = Field(default=None, ge=-300, le=3000)
    range_end: float | None = Field(default=None, ge=-300, le=3000)
    baseline: TpdrBaseline = "linear"
    # True when the instrument draws the peaks downwards.
    invert: bool = False
    # Degrees: the smoothing that finds the peaks; peaks lower than this share (%) of the tallest
    # are left out; shoulders are found from the curvature.
    smoothing: float = Field(default=5.0, gt=0, le=100)
    min_prominence: float = Field(default=3.0, ge=0, le=100)
    shoulders: bool = True
    # Where to start the components (in the temperature unit), in place of the peaks found.
    positions: list[float] | None = Field(default=None, max_length=MAX_TPDR_POSITIONS)
    shape: TpdrShape = "gaussian"
    # µmol of gas per unit of signal x second, from a standard (CuO for H2-TPR, a pulse for
    # TPD), and the sample's mass in mg: the amounts in µmol and µmol/g.
    calibration: float | None = Field(default=None, gt=0, le=1e9)
    sample_mass: float | None = Field(default=None, gt=0, le=100_000)
    # TPD: the pre-exponential factor (1/s) of first-order desorption, for Redhead's energy.
    prefactor: float = Field(default=1e13, ge=1e5, le=1e20)


class TpdrPeak(BaseModel):
    # degrees Celsius: the top of the component and its full width at half height.
    position: float
    fwhm: float
    height: float
    # signal x degrees and signal x seconds, and the share (%) of the components' total.
    area: float
    area_time: float
    share: float
    # µmol and µmol per gram, with a calibration (and a mass).
    amount: float | None
    amount_per_gram: float | None
    # kJ/mol, TPD only: Redhead's activation energy of desorption at this top.
    activation_energy: float | None


class TpdrResult(BaseModel):
    # degrees Celsius, rising and evenly spaced; the signal (turned over if asked) and its
    # baseline.
    temperature: list[float]
    signal: list[float]
    baseline: list[float]
    mode: TpdrMode
    temperature_unit: TemperatureUnit
    # The range analysed, in degrees Celsius, and the signal less its baseline within it.
    range_start: float
    range_end: float
    range_temperature: list[float]
    corrected: list[float]
    # The components and their sum within the range; empty when nothing was fitted.
    peaks: list[TpdrPeak]
    components: list[list[float]]
    fit: list[float] | None
    r_squared: float | None
    # Under the whole corrected curve in the range: signal x degrees, signal x seconds, µmol and
    # µmol/g.
    total_area: float
    total_area_time: float
    total_amount: float | None
    total_per_gram: float | None
    shape: TpdrShape
    heating_rate: float
    calibration: float | None
    sample_mass: float | None
    prefactor: float
