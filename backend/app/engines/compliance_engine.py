from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import (
    CloudResource,
    Policy,
    PolicyEvaluation,
    PostureHistory,
    Scenario,
)

EDUCATIONAL_DISCLAIMER = (
    "Educational Simulated Control Coverage Only — OBSCURA maps synthetic cloud policy "
    "evaluations to publicly documented governance concepts for educational analysis. "
    "This is NOT a formal compliance audit, legal attestation, or third-party certification."
)


@dataclass(frozen=True)
class FrameworkMeta:
    slug: str
    name: str
    short_name: str
    authority: str
    source_url: str
    scope_note: str


@dataclass(frozen=True)
class ControlDefinition:
    framework: str
    concept_ref: str
    title: str
    category: str
    description: str
    source_url: str
    mapped_policy_codes: tuple[str, ...]
    recommendation: str


FRAMEWORKS: tuple[FrameworkMeta, ...] = (
    FrameworkMeta(
        slug="nist_csf_2",
        name="NIST Cybersecurity Framework 2.0",
        short_name="NIST CSF 2.0",
        authority="National Institute of Standards and Technology (NIST CSWP 29)",
        source_url="https://www.nist.gov/cyberframework",
        scope_note=(
            "Selected outcome-oriented cybersecurity governance, asset, protect, "
            "detect, and recovery categories."
        ),
    ),
    FrameworkMeta(
        slug="cis_v8",
        name="CIS Critical Security Controls v8",
        short_name="CIS Controls v8",
        authority="Center for Internet Security (CIS)",
        source_url="https://www.cisecurity.org/controls/v8",
        scope_note=(
            "Selected foundational technical safeguards for cloud inventory, data "
            "protection, accounts, access, logging, and recovery."
        ),
    ),
    FrameworkMeta(
        slug="iso_27001",
        name="ISO/IEC 27001:2022",
        short_name="ISO 27001:2022",
        authority="International Organization for Standardization (ISO/IEC)",
        source_url="https://www.iso.org/standard/27001",
        scope_note=(
            "Selected high-level Annex A organizational and technological control "
            "themes (no proprietary text reproduced)."
        ),
    ),
    FrameworkMeta(
        slug="soc2",
        name="SOC 2 Trust Services Criteria",
        short_name="SOC 2",
        authority="AICPA Trust Services Criteria",
        source_url=(
            "https://www.aicpa-cima.com/topic/audit-assurance/"
            "audit-and-assurance-greater-than-soc-2"
        ),
        scope_note=(
            "Selected Security, Availability, and Confidentiality criteria concepts "
            "mapped to defensive cloud controls."
        ),
    ),
    FrameworkMeta(
        slug="gdpr",
        name="EU General Data Protection Regulation",
        short_name="GDPR",
        authority="European Parliament and Council (Regulation EU 2016/679)",
        source_url="https://gdpr-info.eu/",
        scope_note=(
            "Selected technical and organizational articles addressing minimization, "
            "retention, security of processing, and records."
        ),
    ),
    FrameworkMeta(
        slug="pipeda",
        name="Canadian PIPEDA Fair Information Principles",
        short_name="PIPEDA (Canada)",
        authority="Office of the Privacy Commissioner of Canada (Schedule 1)",
        source_url=(
            "https://www.priv.gc.ca/en/privacy-topics/privacy-laws-in-canada/"
            "the-personal-information-protection-and-electronic-documents-act-pipeda/"
            "p_principle/"
        ),
        scope_note=(
            "Selected Schedule 1 privacy principles covering accountability, limiting "
            "collection/retention, and safeguards."
        ),
    ),
)

FRAMEWORK_MAP: dict[str, FrameworkMeta] = {fw.slug: fw for fw in FRAMEWORKS}

CONTROL_CATALOG: tuple[ControlDefinition, ...] = (
    # ---------------- NIST CSF 2.0 ----------------
    ControlDefinition(
        framework="nist_csf_2",
        concept_ref="GV.OC",
        title="Organizational Context & Governance Oversight",
        category="governance",
        description=(
            "Establish governance approval, ownership accountability, and cost-center "
            "documentation for cloud workloads."
        ),
        source_url="https://www.nist.gov/cyberframework",
        mapped_policy_codes=("OBS-GOV-001", "OBS-OWN-001", "OBS-OWN-002"),
        recommendation=(
            "Assign named technical owners and require security architecture review "
            "sign-off for production apps."
        ),
    ),
    ControlDefinition(
        framework="nist_csf_2",
        concept_ref="ID.AM",
        title="Asset Management & Data Classification",
        category="data_classification",
        description=(
            "Maintain accurate inventory classification and prevent restricted data "
            "from entering non-production tiers."
        ),
        source_url="https://www.nist.gov/cyberframework",
        mapped_policy_codes=("OBS-CLS-001", "OBS-CLS-002", "OBS-SEP-002"),
        recommendation=(
            "Enforce mandatory sensitivity tagging, automated DLP on restricted "
            "stores, and strict prod/non-prod data boundaries."
        ),
    ),
    ControlDefinition(
        framework="nist_csf_2",
        concept_ref="PR.AA",
        title="Identity Management, Authentication & Access Control",
        category="mfa",
        description=(
            "Enforce MFA, phishing-resistant factors, periodic access reviews, dormant "
            "account removal, and least privilege."
        ),
        source_url="https://www.nist.gov/cyberframework",
        mapped_policy_codes=(
            "OBS-MFA-001",
            "OBS-MFA-002",
            "OBS-REV-001",
            "OBS-REV-002",
            "OBS-LP-001",
            "OBS-LP-002",
        ),
        recommendation=(
            "Mandate phishing-resistant MFA in production, complete overdue access "
            "reviews, and remove wildcard IAM roles."
        ),
    ),
    ControlDefinition(
        framework="nist_csf_2",
        concept_ref="PR.DS",
        title="Data Security (At Rest, In Transit & Keys)",
        category="encryption",
        description=(
            "Protect confidentiality and integrity via encryption at rest, TLS in "
            "transit, key rotation, and HSM backing."
        ),
        source_url="https://www.nist.gov/cyberframework",
        mapped_policy_codes=(
            "OBS-ENC-001",
            "OBS-ENC-002",
            "OBS-ENC-003",
            "OBS-ENC-004",
            "OBS-GOV-003",
        ),
        recommendation=(
            "Enable KMS AES-256 encryption at rest, enforce TLS 1.2+, and automate "
            "annual HSM-backed key rotation."
        ),
    ),
    ControlDefinition(
        framework="nist_csf_2",
        concept_ref="PR.IR",
        title="Technology Infrastructure Resilience & Segmentation",
        category="environment_separation",
        description=(
            "Isolate production virtual networks, enforce segmentation, and block "
            "direct public exposure of sensitive stores."
        ),
        source_url="https://www.nist.gov/cyberframework",
        mapped_policy_codes=("OBS-SEP-001", "OBS-GOV-002", "OBS-LP-003"),
        recommendation=(
            "Remove non-production VPC peering into production and restrict sensitive "
            "assets to private subnets."
        ),
    ),
    ControlDefinition(
        framework="nist_csf_2",
        concept_ref="DE.CM",
        title="Continuous Security Monitoring & Audit Logging",
        category="logging",
        description=(
            "Collect audit logs across cloud assets, retain immutable log archives, "
            "and forward telemetry to SIEM."
        ),
        source_url="https://www.nist.gov/cyberframework",
        mapped_policy_codes=("OBS-LOG-001", "OBS-LOG-002", "OBS-LOG-003", "OBS-RET-001"),
        recommendation=(
            "Enable centralized audit logging with immutable storage locks and at "
            "least 90-day retention."
        ),
    ),
    ControlDefinition(
        framework="nist_csf_2",
        concept_ref="RC.RP",
        title="Backup & Recovery Plan Execution Readiness",
        category="backup",
        description=(
            "Maintain automated, regularly tested, immutable backups for stateful "
            "databases and storage."
        ),
        source_url="https://www.nist.gov/cyberframework",
        mapped_policy_codes=("OBS-BKP-001", "OBS-BKP-002", "OBS-BKP-003"),
        recommendation=(
            "Enable automated backups with WORM immutability locks in production and "
            "perform 90-day restore drills."
        ),
    ),
    # ---------------- CIS Controls v8 ----------------
    ControlDefinition(
        framework="cis_v8",
        concept_ref="CIS-1",
        title="Inventory and Control of Enterprise Assets",
        category="ownership",
        description=(
            "Maintain asset ownership accountability and governance metadata across "
            "all cloud environments."
        ),
        source_url="https://www.cisecurity.org/controls/v8",
        mapped_policy_codes=("OBS-OWN-001", "OBS-OWN-002", "OBS-GOV-001"),
        recommendation=(
            "Enforce mandatory owner and cost-center tagging via "
            "infrastructure-as-code policy gates."
        ),
    ),
    ControlDefinition(
        framework="cis_v8",
        concept_ref="CIS-3",
        title="Data Protection",
        category="encryption",
        description=(
            "Classify sensitive data, enforce retention bounds, enable DLP, and "
            "encrypt data at rest and in transit."
        ),
        source_url="https://www.cisecurity.org/controls/v8",
        mapped_policy_codes=(
            "OBS-ENC-001",
            "OBS-ENC-002",
            "OBS-CLS-001",
            "OBS-CLS-002",
            "OBS-RET-002",
            "OBS-SEP-002",
        ),
        recommendation=(
            "Classify every data store, encrypt at rest and in transit, and apply "
            "automated retention expiration."
        ),
    ),
    ControlDefinition(
        framework="cis_v8",
        concept_ref="CIS-5",
        title="Account Management",
        category="access_review",
        description=(
            "Deactivate dormant accounts and restrict service identities to scoped "
            "workload privileges."
        ),
        source_url="https://www.cisecurity.org/controls/v8",
        mapped_policy_codes=("OBS-REV-002", "OBS-LP-002"),
        recommendation=(
            "Automate deactivation of identities idle >90 days and right-size service "
            "account policies."
        ),
    ),
    ControlDefinition(
        framework="cis_v8",
        concept_ref="CIS-6",
        title="Access Control Management",
        category="mfa",
        description=(
            "Require MFA for all users, conduct regular access reviews, and enforce "
            "least privilege."
        ),
        source_url="https://www.cisecurity.org/controls/v8",
        mapped_policy_codes=("OBS-MFA-001", "OBS-MFA-002", "OBS-REV-001", "OBS-LP-001"),
        recommendation=(
            "Enforce conditional-access MFA, quarterly access recertification, and "
            "removal of wildcard privileges."
        ),
    ),
    ControlDefinition(
        framework="cis_v8",
        concept_ref="CIS-8",
        title="Audit Log Management",
        category="logging",
        description=(
            "Enable comprehensive security logging, immutable log retention, and "
            "centralized SIEM ingestion."
        ),
        source_url="https://www.cisecurity.org/controls/v8",
        mapped_policy_codes=("OBS-LOG-001", "OBS-LOG-002", "OBS-LOG-003", "OBS-RET-001"),
        recommendation=(
            "Enable cloud audit trails on every resource and forward immutable logs to "
            "a central SIEM."
        ),
    ),
    ControlDefinition(
        framework="cis_v8",
        concept_ref="CIS-11",
        title="Data Recovery",
        category="backup",
        description=(
            "Establish automated backups, periodic restore testing, and immutable "
            "backup protection."
        ),
        source_url="https://www.cisecurity.org/controls/v8",
        mapped_policy_codes=("OBS-BKP-001", "OBS-BKP-002", "OBS-BKP-003"),
        recommendation=(
            "Configure daily automated snapshots with object-lock immutability and "
            "quarterly restore validation."
        ),
    ),
    ControlDefinition(
        framework="cis_v8",
        concept_ref="CIS-12",
        title="Network Infrastructure Management",
        category="environment_separation",
        description=(
            "Maintain segmented virtual networks, isolate production tiers, and "
            "prevent public exposure of sensitive assets."
        ),
        source_url="https://www.cisecurity.org/controls/v8",
        mapped_policy_codes=("OBS-SEP-001", "OBS-GOV-002", "OBS-LP-003"),
        recommendation=(
            "Implement private network boundaries, VPC flow telemetry, and strict "
            "prod/dev network isolation."
        ),
    ),
    # ---------------- ISO/IEC 27001:2022 ----------------
    ControlDefinition(
        framework="iso_27001",
        concept_ref="A.5.9",
        title="Inventory of Information and Associated Assets",
        category="ownership",
        description=(
            "Identify information assets, assign responsible owners, and apply "
            "sensitivity classification labels."
        ),
        source_url="https://www.iso.org/standard/27001",
        mapped_policy_codes=("OBS-OWN-001", "OBS-OWN-002", "OBS-CLS-001"),
        recommendation=(
            "Tag all synthetic assets with an accountable technical owner and verified "
            "data sensitivity tier."
        ),
    ),
    ControlDefinition(
        framework="iso_27001",
        concept_ref="A.5.15",
        title="Access Control",
        category="least_privilege",
        description=(
            "Restrict access to cloud services and sensitive data stores based on "
            "least-privilege and network boundaries."
        ),
        source_url="https://www.iso.org/standard/27001",
        mapped_policy_codes=("OBS-LP-001", "OBS-LP-002", "OBS-LP-003"),
        recommendation=(
            "Eliminate overly broad IAM permissions and block public internet exposure "
            "on confidential data stores."
        ),
    ),
    ControlDefinition(
        framework="iso_27001",
        concept_ref="A.5.18",
        title="Access Rights Lifecycle & Periodic Review",
        category="access_review",
        description=(
            "Review user access rights periodically and promptly disable inactive or "
            "unneeded accounts."
        ),
        source_url="https://www.iso.org/standard/27001",
        mapped_policy_codes=("OBS-REV-001", "OBS-REV-002"),
        recommendation=(
            "Run 90-day identity recertification campaigns and suspend dormant "
            "accounts automatically."
        ),
    ),
    ControlDefinition(
        framework="iso_27001",
        concept_ref="A.8.5",
        title="Secure Authentication",
        category="mfa",
        description=(
            "Implement strong multi-factor and phishing-resistant authentication for "
            "human identities."
        ),
        source_url="https://www.iso.org/standard/27001",
        mapped_policy_codes=("OBS-MFA-001", "OBS-MFA-002"),
        recommendation=(
            "Require FIDO2/hardware MFA for production accounts and standard MFA for "
            "all remaining identities."
        ),
    ),
    ControlDefinition(
        framework="iso_27001",
        concept_ref="A.8.13",
        title="Information Backup",
        category="backup",
        description=(
            "Maintain and periodically test protected backup copies of critical cloud "
            "information."
        ),
        source_url="https://www.iso.org/standard/27001",
        mapped_policy_codes=("OBS-BKP-001", "OBS-BKP-002", "OBS-BKP-003"),
        recommendation=(
            "Ensure automated backups are enabled, immutably locked in prod, and "
            "tested every 90 days."
        ),
    ),
    ControlDefinition(
        framework="iso_27001",
        concept_ref="A.8.15",
        title="Logging and Monitoring",
        category="logging",
        description=(
            "Produce, protect, and retain tamper-resistant audit logs for security "
            "event analysis."
        ),
        source_url="https://www.iso.org/standard/27001",
        mapped_policy_codes=("OBS-LOG-001", "OBS-LOG-002", "OBS-LOG-003", "OBS-RET-001"),
        recommendation=(
            "Activate immutable cloud logging with centralized SIEM collection and "
            "≥90-day retention."
        ),
    ),
    ControlDefinition(
        framework="iso_27001",
        concept_ref="A.8.24",
        title="Use of Cryptography",
        category="encryption",
        description=(
            "Apply strong encryption at rest and in transit with managed key lifecycle "
            "and HSM backing."
        ),
        source_url="https://www.iso.org/standard/27001",
        mapped_policy_codes=(
            "OBS-ENC-001",
            "OBS-ENC-002",
            "OBS-ENC-003",
            "OBS-ENC-004",
            "OBS-GOV-003",
        ),
        recommendation=(
            "Enforce KMS encryption across all data stores, TLS in transit, and annual "
            "HSM key rotation."
        ),
    ),
    # ---------------- SOC 2 Trust Services Criteria ----------------
    ControlDefinition(
        framework="soc2",
        concept_ref="CC6.1",
        title="Logical Access Security & Cryptographic Protection",
        category="encryption",
        description=(
            "Protect logical access via strong authentication, encryption, and "
            "cryptographic key management."
        ),
        source_url=(
            "https://www.aicpa-cima.com/topic/audit-assurance/"
            "audit-and-assurance-greater-than-soc-2"
        ),
        mapped_policy_codes=(
            "OBS-MFA-001",
            "OBS-MFA-002",
            "OBS-ENC-001",
            "OBS-ENC-003",
            "OBS-ENC-004",
            "OBS-GOV-003",
        ),
        recommendation=(
            "Close MFA and encryption-at-rest gaps while keeping KMS keys rotated "
            "within 365 days."
        ),
    ),
    ControlDefinition(
        framework="soc2",
        concept_ref="CC6.2",
        title="Identity Provisioning, Review & Deactivation",
        category="access_review",
        description="Conduct periodic access reviews and deprovision dormant identities promptly.",
        source_url=(
            "https://www.aicpa-cima.com/topic/audit-assurance/"
            "audit-and-assurance-greater-than-soc-2"
        ),
        mapped_policy_codes=("OBS-REV-001", "OBS-REV-002"),
        recommendation=(
            "Complete overdue identity reviews and disable inactive accounts exceeding " "90 days."
        ),
    ),
    ControlDefinition(
        framework="soc2",
        concept_ref="CC6.3",
        title="Role-Based Access & Least Privilege",
        category="least_privilege",
        description=(
            "Authorize human and service identities with minimum permissions required "
            "for business roles."
        ),
        source_url=(
            "https://www.aicpa-cima.com/topic/audit-assurance/"
            "audit-and-assurance-greater-than-soc-2"
        ),
        mapped_policy_codes=("OBS-LP-001", "OBS-LP-002"),
        recommendation=(
            "Remove wildcard permissions on user roles and tighten service-identity " "IAM scopes."
        ),
    ),
    ControlDefinition(
        framework="soc2",
        concept_ref="CC6.6",
        title="Boundary Protection & Encryption in Transit",
        category="environment_separation",
        description=(
            "Protect transmission and network boundaries through TLS, segmentation, "
            "and non-public sensitive stores."
        ),
        source_url=(
            "https://www.aicpa-cima.com/topic/audit-assurance/"
            "audit-and-assurance-greater-than-soc-2"
        ),
        mapped_policy_codes=("OBS-ENC-002", "OBS-SEP-001", "OBS-GOV-002", "OBS-LP-003"),
        recommendation=(
            "Enforce TLS 1.2+ on endpoints, isolate production VPCs, and revoke public "
            "exposure on confidential assets."
        ),
    ),
    ControlDefinition(
        framework="soc2",
        concept_ref="CC7.2",
        title="System Operations Monitoring & Audit Logging",
        category="logging",
        description=(
            "Monitor infrastructure continuously with immutable audit trails and "
            "centralized SIEM alerting."
        ),
        source_url=(
            "https://www.aicpa-cima.com/topic/audit-assurance/"
            "audit-and-assurance-greater-than-soc-2"
        ),
        mapped_policy_codes=("OBS-LOG-001", "OBS-LOG-002", "OBS-LOG-003", "OBS-RET-001"),
        recommendation=(
            "Ensure logging is active across all assets with immutable retention and "
            "SIEM forwarding."
        ),
    ),
    ControlDefinition(
        framework="soc2",
        concept_ref="A1.2",
        title="Availability & Recovery Backups",
        category="backup",
        description="Maintain tested, immutable backups to support recovery objectives.",
        source_url=(
            "https://www.aicpa-cima.com/topic/audit-assurance/"
            "audit-and-assurance-greater-than-soc-2"
        ),
        mapped_policy_codes=("OBS-BKP-001", "OBS-BKP-002", "OBS-BKP-003"),
        recommendation=(
            "Enable automated immutable backups and record quarterly restore " "verification tests."
        ),
    ),
    ControlDefinition(
        framework="soc2",
        concept_ref="C1.1",
        title="Confidentiality Classification & Retention Disposal",
        category="data_classification",
        description=(
            "Identify confidential information, protect with DLP, and enforce defined "
            "retention bounds."
        ),
        source_url=(
            "https://www.aicpa-cima.com/topic/audit-assurance/"
            "audit-and-assurance-greater-than-soc-2"
        ),
        mapped_policy_codes=("OBS-CLS-001", "OBS-CLS-002", "OBS-RET-002", "OBS-SEP-002"),
        recommendation=(
            "Classify confidential assets, enable DLP scanning, and remove restricted "
            "data from dev/test tiers."
        ),
    ),
    # ---------------- GDPR (EU 2016/679) ----------------
    ControlDefinition(
        framework="gdpr",
        concept_ref="Art. 5(1)(c)",
        title="Data Minimisation & Environment Segregation",
        category="environment_separation",
        description=(
            "Limit personal data footprint by preventing restricted personal data from "
            "proliferating into non-production."
        ),
        source_url="https://gdpr-info.eu/art-5-gdpr/",
        mapped_policy_codes=("OBS-SEP-002", "OBS-CLS-001", "OBS-CLS-002"),
        recommendation=(
            "Purge restricted personal data from dev/test environments and enable DLP "
            "monitoring."
        ),
    ),
    ControlDefinition(
        framework="gdpr",
        concept_ref="Art. 5(1)(e)",
        title="Storage Limitation (Bounded Retention)",
        category="retention",
        description=(
            "Ensure restricted personal data is not retained longer than necessary "
            "(≤365 simulated days)."
        ),
        source_url="https://gdpr-info.eu/art-5-gdpr/",
        mapped_policy_codes=("OBS-RET-002",),
        recommendation=(
            "Configure automated lifecycle deletion policies bounding restricted "
            "personal data within 365 days."
        ),
    ),
    ControlDefinition(
        framework="gdpr",
        concept_ref="Art. 25",
        title="Data Protection by Design and by Default",
        category="least_privilege",
        description=(
            "Apply least privilege, architecture governance reviews, and non-public "
            "defaults for sensitive data."
        ),
        source_url="https://gdpr-info.eu/art-25-gdpr/",
        mapped_policy_codes=("OBS-LP-001", "OBS-LP-002", "OBS-LP-003", "OBS-GOV-001"),
        recommendation=(
            "Default sensitive stores to private access and enforce security "
            "architecture reviews before release."
        ),
    ),
    ControlDefinition(
        framework="gdpr",
        concept_ref="Art. 30",
        title="Records of Processing & Asset Accountability",
        category="ownership",
        description=(
            "Maintain clear ownership and governance accountability for systems "
            "processing personal data."
        ),
        source_url="https://gdpr-info.eu/art-30-gdpr/",
        mapped_policy_codes=("OBS-OWN-001", "OBS-OWN-002", "OBS-CLS-001"),
        recommendation=(
            "Document technical owners, cost centers, and data classification metadata "
            "on all data assets."
        ),
    ),
    ControlDefinition(
        framework="gdpr",
        concept_ref="Art. 32",
        title="Security of Processing (Encryption, Access & Resilience)",
        category="encryption",
        description=(
            "Implement technical safeguards including encryption at rest/transit, MFA, "
            "and resilient backup recovery."
        ),
        source_url="https://gdpr-info.eu/art-32-gdpr/",
        mapped_policy_codes=(
            "OBS-ENC-001",
            "OBS-ENC-002",
            "OBS-MFA-001",
            "OBS-BKP-001",
            "OBS-BKP-003",
        ),
        recommendation=(
            "Enforce AES-256 encryption, TLS in transit, MFA on identities, and "
            "immutable recovery backups."
        ),
    ),
    ControlDefinition(
        framework="gdpr",
        concept_ref="Art. 33",
        title="Breach Detection & Audit Evidence Readiness",
        category="logging",
        description=(
            "Maintain tamper-evident security audit logs and SIEM forwarding to detect "
            "and investigate incidents."
        ),
        source_url="https://gdpr-info.eu/art-33-gdpr/",
        mapped_policy_codes=("OBS-LOG-001", "OBS-LOG-002", "OBS-LOG-003"),
        recommendation=(
            "Enable centralized immutable audit logging and SIEM monitoring for rapid "
            "breach detection."
        ),
    ),
    # ---------------- Canadian PIPEDA (Schedule 1) ----------------
    ControlDefinition(
        framework="pipeda",
        concept_ref="Principle 1",
        title="Accountability",
        category="ownership",
        description=(
            "Assign named accountability, governance sign-off, and periodic access "
            "oversight for personal information systems."
        ),
        source_url=(
            "https://www.priv.gc.ca/en/privacy-topics/privacy-laws-in-canada/"
            "the-personal-information-protection-and-electronic-documents-act-pipeda/"
            "p_principle/"
        ),
        mapped_policy_codes=("OBS-OWN-001", "OBS-OWN-002", "OBS-GOV-001", "OBS-REV-001"),
        recommendation=(
            "Assign accountable technical owners and maintain documented quarterly "
            "access reviews."
        ),
    ),
    ControlDefinition(
        framework="pipeda",
        concept_ref="Principle 4",
        title="Limiting Collection & Classification Scope",
        category="data_classification",
        description=(
            "Classify personal data repositories and prevent unnecessary duplication "
            "into non-production tiers."
        ),
        source_url=(
            "https://www.priv.gc.ca/en/privacy-topics/privacy-laws-in-canada/"
            "the-personal-information-protection-and-electronic-documents-act-pipeda/"
            "p_principle/"
        ),
        mapped_policy_codes=("OBS-CLS-001", "OBS-CLS-002", "OBS-SEP-002"),
        recommendation=(
            "Tag all personal data repositories, activate DLP controls, and keep "
            "restricted PII out of dev/test."
        ),
    ),
    ControlDefinition(
        framework="pipeda",
        concept_ref="Principle 5",
        title="Limiting Use, Disclosure, and Retention",
        category="retention",
        description=(
            "Bound retention of personal data and prevent unauthorized disclosure via "
            "public exposure or excess access."
        ),
        source_url=(
            "https://www.priv.gc.ca/en/privacy-topics/privacy-laws-in-canada/"
            "the-personal-information-protection-and-electronic-documents-act-pipeda/"
            "p_principle/"
        ),
        mapped_policy_codes=("OBS-RET-002", "OBS-LP-003", "OBS-REV-002"),
        recommendation=(
            "Enforce ≤365-day retention limits on restricted PII, close public "
            "exposure, and disable dormant accounts."
        ),
    ),
    ControlDefinition(
        framework="pipeda",
        concept_ref="Principle 7",
        title="Safeguards",
        category="encryption",
        description=(
            "Protect personal information with security safeguards appropriate to "
            "sensitivity (encryption, MFA, least privilege, backups)."
        ),
        source_url=(
            "https://www.priv.gc.ca/en/privacy-topics/privacy-laws-in-canada/"
            "the-personal-information-protection-and-electronic-documents-act-pipeda/"
            "p_principle/"
        ),
        mapped_policy_codes=(
            "OBS-ENC-001",
            "OBS-ENC-002",
            "OBS-MFA-001",
            "OBS-LP-001",
            "OBS-BKP-001",
        ),
        recommendation=(
            "Strengthen technical safeguards via encryption at rest/transit, MFA "
            "enforcement, and least-privilege IAM."
        ),
    ),
    ControlDefinition(
        framework="pipeda",
        concept_ref="Principle 8",
        title="Openness & Verifiable Auditability",
        category="logging",
        description=(
            "Maintain clear audit trails and verifiable security logging over personal "
            "data environments."
        ),
        source_url=(
            "https://www.priv.gc.ca/en/privacy-topics/privacy-laws-in-canada/"
            "the-personal-information-protection-and-electronic-documents-act-pipeda/"
            "p_principle/"
        ),
        mapped_policy_codes=("OBS-LOG-001", "OBS-LOG-002", "OBS-RET-001"),
        recommendation=(
            "Enable immutable audit logging with ≥90-day retention across all personal "
            "information stores."
        ),
    ),
)


def _evaluate_control(
    ctrl: ControlDefinition,
    evals_by_policy_code: dict[str, list[tuple[PolicyEvaluation, CloudResource, Policy]]],
) -> dict[str, Any]:
    pass_cnt = 0
    fail_cnt = 0
    unknown_cnt = 0
    na_cnt = 0
    critical_fail_cnt = 0
    evidence: list[dict[str, Any]] = []
    affected_uids: set[str] = set()
    affected_preview: list[dict[str, Any]] = []

    for code in ctrl.mapped_policy_codes:
        rows = evals_by_policy_code.get(code, [])
        for ev, res, pol in rows:
            if ev.outcome == "pass":
                pass_cnt += 1
            elif ev.outcome == "fail":
                fail_cnt += 1
                if pol.severity == "critical":
                    critical_fail_cnt += 1
                if res.resource_uid not in affected_uids:
                    affected_uids.add(res.resource_uid)
                    if len(affected_preview) < 8:
                        affected_preview.append(
                            {
                                "resource_uid": res.resource_uid,
                                "name": res.name,
                                "provider": res.provider,
                                "environment": res.environment,
                                "policy_code": code,
                                "severity": pol.severity,
                            }
                        )
            elif ev.outcome == "unknown":
                unknown_cnt += 1
                if res.resource_uid not in affected_uids:
                    affected_uids.add(res.resource_uid)
            else:
                na_cnt += 1

            if len(evidence) < 6 and ev.outcome in {"pass", "fail", "unknown"}:
                evidence.append(
                    {
                        "policy_code": code,
                        "resource_uid": res.resource_uid,
                        "resource_name": res.name,
                        "provider": res.provider,
                        "outcome": ev.outcome,
                        "reason": ev.reason,
                    }
                )

    applicable = pass_cnt + fail_cnt + unknown_cnt
    if applicable == 0:
        status = "not_applicable"
        coverage_pct = 100.0
    elif unknown_cnt > 0 and pass_cnt == 0 and fail_cnt == 0:
        status = "unknown"
        coverage_pct = 0.0
    else:
        coverage_pct = round((pass_cnt / applicable) * 100.0, 1)
        if coverage_pct >= 90.0 and critical_fail_cnt == 0 and unknown_cnt == 0:
            status = "passed"
        elif unknown_cnt > fail_cnt and pass_cnt < applicable * 0.5:
            status = "unknown"
        else:
            status = "failed"

    return {
        "framework": ctrl.framework,
        "framework_name": FRAMEWORK_MAP[ctrl.framework].short_name,
        "concept_ref": ctrl.concept_ref,
        "title": ctrl.title,
        "category": ctrl.category,
        "description": ctrl.description,
        "source_url": ctrl.source_url,
        "mapped_policy_codes": list(ctrl.mapped_policy_codes),
        "status": status,
        "coverage_pct": coverage_pct,
        "counts": {
            "passed": pass_cnt,
            "failed": fail_cnt,
            "unknown": unknown_cnt,
            "not_applicable": na_cnt,
            "applicable_total": applicable,
        },
        "affected_resource_count": len(affected_uids),
        "affected_resources": affected_preview,
        "supporting_evidence": evidence,
        "recommendation": ctrl.recommendation,
    }


def evaluate_compliance_for_scenario(
    db: Session,
    scenario: Scenario,
    selected_framework: str | None = None,
) -> dict[str, Any]:
    """Evaluate all 6 educational compliance frameworks from stored policy evaluations."""
    rows = db.execute(
        select(PolicyEvaluation, CloudResource, Policy)
        .join(CloudResource, PolicyEvaluation.resource_id == CloudResource.id)
        .join(Policy, PolicyEvaluation.policy_id == Policy.id)
        .where(PolicyEvaluation.scenario_id == scenario.id)
        .order_by(Policy.policy_code.asc(), CloudResource.resource_uid.asc())
    ).all()

    evals_by_code: dict[str, list[tuple[PolicyEvaluation, CloudResource, Policy]]] = {}
    for ev, res, pol in rows:
        evals_by_code.setdefault(pol.policy_code, []).append((ev, res, pol))

    all_evaluated = [_evaluate_control(ctrl, evals_by_code) for ctrl in CONTROL_CATALOG]

    by_fw: dict[str, list[dict[str, Any]]] = {fw.slug: [] for fw in FRAMEWORKS}
    for item in all_evaluated:
        by_fw[item["framework"]].append(item)

    # Fetch 90-day history to build internally consistent framework coverage trends
    history_rows = list(
        db.scalars(
            select(PostureHistory)
            .where(
                PostureHistory.scenario_id == scenario.id,
                PostureHistory.provider == "all",
                PostureHistory.environment == "all",
            )
            .order_by(PostureHistory.snapshot_date.asc())
        ).all()
    )
    latest_hist_comp = history_rows[-1].compliance_pct if history_rows else 75.0

    framework_summaries: list[dict[str, Any]] = []
    for fw in FRAMEWORKS:
        ctrls = by_fw[fw.slug]
        passed_controls = sum(1 for c in ctrls if c["status"] == "passed")
        failed_controls = sum(1 for c in ctrls if c["status"] == "failed")
        unknown_controls = sum(1 for c in ctrls if c["status"] == "unknown")
        na_controls = sum(1 for c in ctrls if c["status"] == "not_applicable")

        total_applicable_evals = sum(c["counts"]["applicable_total"] for c in ctrls)
        total_passed_evals = sum(c["counts"]["passed"] for c in ctrls)
        coverage_pct = (
            round((total_passed_evals / total_applicable_evals) * 100.0, 1)
            if total_applicable_evals > 0
            else 100.0
        )

        # Anchor framework trend to scenario's stored PostureHistory compliance curve
        offset = coverage_pct - latest_hist_comp
        trend = [
            {
                "date": h.snapshot_date.isoformat(),
                "coverage_pct": round(max(0.0, min(100.0, h.compliance_pct + offset)), 1),
            }
            for h in history_rows[::6]
        ]
        if history_rows and (
            not trend or trend[-1]["date"] != history_rows[-1].snapshot_date.isoformat()
        ):
            trend.append(
                {
                    "date": history_rows[-1].snapshot_date.isoformat(),
                    "coverage_pct": coverage_pct,
                }
            )

        framework_summaries.append(
            {
                "slug": fw.slug,
                "name": fw.name,
                "short_name": fw.short_name,
                "authority": fw.authority,
                "source_url": fw.source_url,
                "scope_note": fw.scope_note,
                "coverage_pct": coverage_pct,
                "total_controls": len(ctrls),
                "passed_controls": passed_controls,
                "failed_controls": failed_controls,
                "unknown_controls": unknown_controls,
                "not_applicable_controls": na_controls,
                "historical_trend": trend,
            }
        )

    active_slug = (
        selected_framework
        if selected_framework and selected_framework in FRAMEWORK_MAP
        else FRAMEWORKS[0].slug
    )
    active_controls = by_fw[active_slug]

    # Build Cross-Framework Control Mapping Matrix grouped by defensive control domain
    category_map: dict[str, dict[str, Any]] = {}
    for ctrl in all_evaluated:
        cat = ctrl["category"]
        bucket = category_map.setdefault(
            cat,
            {
                "category": cat,
                "category_label": cat.replace("_", " ").title(),
                "frameworks": {},
                "related_policies": set(),
                "affected_resources": 0,
                "recommendations": [],
            },
        )
        fw_entry = bucket["frameworks"].setdefault(ctrl["framework"], [])
        fw_entry.append(
            {
                "concept_ref": ctrl["concept_ref"],
                "title": ctrl["title"],
                "status": ctrl["status"],
                "coverage_pct": ctrl["coverage_pct"],
                "source_url": ctrl["source_url"],
            }
        )
        bucket["related_policies"].update(ctrl["mapped_policy_codes"])
        bucket["affected_resources"] = max(
            bucket["affected_resources"],
            ctrl["affected_resource_count"],
        )
        if ctrl["recommendation"] not in bucket["recommendations"]:
            bucket["recommendations"].append(ctrl["recommendation"])

    cross_framework_matrix = [
        {
            "category": row["category"],
            "category_label": row["category_label"],
            "frameworks_supported_count": len(row["frameworks"]),
            "frameworks": row["frameworks"],
            "related_policies": sorted(row["related_policies"]),
            "affected_resources": row["affected_resources"],
            "recommended_action": row["recommendations"][0] if row["recommendations"] else "",
        }
        for row in sorted(
            category_map.values(),
            key=lambda x: (-len(x["frameworks"]), x["category_label"]),
        )
    ]

    return {
        "scenario_slug": scenario.slug,
        "scenario_name": scenario.name,
        "seed": scenario.seed,
        "disclaimer": EDUCATIONAL_DISCLAIMER,
        "selected_framework": active_slug,
        "frameworks": framework_summaries,
        "controls": active_controls,
        "all_controls": all_evaluated,
        "cross_framework_matrix": cross_framework_matrix,
    }
