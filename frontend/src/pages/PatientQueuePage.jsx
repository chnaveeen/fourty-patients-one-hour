import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowUpDown, ShieldAlert, UserPlus } from 'lucide-react';
import CategoryEditModal from '../components/CategoryEditModal';
import LoadingSpinner from '../components/LoadingSpinner';
import PatientCard from '../components/PatientCard';
import PatientTable from '../components/PatientTable';
import PotentialEmergencyPanel from '../components/PotentialEmergencyPanel';
import SearchBar from '../components/SearchBar';
import { useApp } from '../hooks/useApp';
import {
  getAIWarningMeta,
  getPriorityMeta,
  getReassessmentStatus,
} from '../utils/clinicalHelpers';
import { canAssignClinicalPriority } from '../utils/permissions';

const PAGE_SIZE = 10;

const QUEUE_FILTERS = [
  { key: 'ALL', label: 'All Patients' },
  { key: 'EMERGENCY', label: 'Potential Emergency Warnings' },
  { key: 'AWAITING', label: 'Awaiting Staff Assessment' },
  { key: 'REVIEW_REQUIRED', label: 'Staff Review Required' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'REASSESSMENT_DUE', label: 'Reassessment Due' },
  { key: 'COMPLETED', label: 'Completed' },
];

export default function PatientQueuePage() {
  const {
    currentUser,
    patients,
    staffList,
    notifications,
    preferences,
    assignClinicalPriority,
    acknowledgeNotification,
    dataLoading,
  } = useApp();
  const [searchParams] = useSearchParams();

  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState(
    () => searchParams.get('filter') || 'ALL'
  );
  const [orderMode, setOrderMode] = useState('staff'); // 'staff' | 'ai_suggested'
  const [page, setPage] = useState(1);
  const [editingPatient, setEditingPatient] = useState(null);

  const canPrioritise = canAssignClinicalPriority(currentUser?.role);

  useEffect(() => {
    const f = searchParams.get('filter');
    if (f) setActiveFilter(f);
  }, [searchParams]);

  const filteredAndSorted = useMemo(() => {
    const nowMs = Date.now();
    const q = search.trim().toLowerCase();

    const list = patients.filter((p) => {
      if (q) {
        const matchesQuery =
          p.id.toLowerCase().includes(q) ||
          (p.displayName || '').toLowerCase().includes(q) ||
          (p.chiefComplaint || '').toLowerCase().includes(q) ||
          (p.aiWarningReason || '').toLowerCase().includes(q) ||
          (p.assignedStaff || '').toLowerCase().includes(q);
        if (!matchesQuery) return false;
      }

      const reassess = getReassessmentStatus(p, nowMs, preferences.reassessIntervals);
      const revStatus = p.reviewStatus || 'Awaiting Staff Assessment';
      const clinPriority = p.clinicalPriority || 'Unassigned';

      if (activeFilter === 'EMERGENCY') {
        return p.aiWarningCategory === 'Potential Emergency Warning';
      }
      if (activeFilter === 'AWAITING') {
        return clinPriority === 'Unassigned' || revStatus === 'Awaiting Staff Assessment';
      }
      if (activeFilter === 'REVIEW_REQUIRED') {
        return (
          revStatus === 'Staff Review Required' ||
          p.aiWarningCategory === 'Potential Emergency Warning' ||
          p.aiWarningCategory === 'Urgent Staff Review Suggested' ||
          (p.aiFlags || p.aiSummary?.aiFlags || []).length > 0
        );
      }
      if (activeFilter === 'IN_PROGRESS') {
        return revStatus === 'In Progress';
      }
      if (activeFilter === 'REASSESSMENT_DUE') {
        return (
          revStatus === 'Reassessment Due' ||
          reassess.status === 'overdue' ||
          reassess.status === 'due_soon'
        );
      }
      if (activeFilter === 'COMPLETED') {
        return revStatus === 'Completed';
      }
      return true;
    });

    list.sort((a, b) => {
      const aDone = a.reviewStatus === 'Completed' ? 1 : 0;
      const bDone = b.reviewStatus === 'Completed' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;

      if (orderMode === 'ai_suggested') {
        const aWarnRank = getAIWarningMeta(a.aiWarningCategory).rank;
        const bWarnRank = getAIWarningMeta(b.aiWarningCategory).rank;
        if (aWarnRank !== bWarnRank) return aWarnRank - bWarnRank;
        return new Date(a.arrivalTime).getTime() - new Date(b.arrivalTime).getTime();
      }

      // Default: Staff-controlled clinical priority & arrival time (never auto-replaced by AI)
      const aMeta = getPriorityMeta(a.clinicalPriority);
      const bMeta = getPriorityMeta(b.clinicalPriority);
      const aTier = aMeta.rank === 1 ? 1 : aMeta.rank === 0 ? 2 : aMeta.rank + 1;
      const bTier = bMeta.rank === 1 ? 1 : bMeta.rank === 0 ? 2 : bMeta.rank + 1;
      if (aTier !== bTier) return aTier - bTier;

      return new Date(a.arrivalTime).getTime() - new Date(b.arrivalTime).getTime();
    });

    return list;
  }, [patients, search, activeFilter, orderMode, preferences.reassessIntervals]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedPatients = filteredAndSorted.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Patient Queue</h2>
          <p className="page-description">
            Intelligent casualty queue displaying documented emergency warnings alongside staff-assigned clinical priority.
          </p>
        </div>

        <div className="page-actions">
          <Link to="/register" className="btn btn-secondary">
            <UserPlus size={16} />
            Register Patient
          </Link>
        </div>
      </div>

      {/* Dedicated Potential Emergency Warnings Panel */}
      <PotentialEmergencyPanel
        patients={patients}
        notifications={notifications}
        canAssignPriority={canPrioritise}
        onEditPriority={setEditingPatient}
        onAcknowledgeNotification={acknowledgeNotification}
      />

      <div className="alert alert--info" style={{ marginBottom: '16px' }}>
        <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
        <span>
          <strong>Clinical Safety &amp; Priority Separation:</strong> AI warnings highlight documented signs and offer a suggested review order. Qualified staff retain full control over confirmed clinical priority; absence of an AI warning does not confirm a patient is safe.
        </span>
      </div>

      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ flex: '1 1 260px' }}>
              <SearchBar
                value={search}
                onChange={(val) => {
                  setSearch(val);
                  setPage(1);
                }}
                placeholder="Search by Patient ID, name, complaint, warning reason, or staff..."
                ariaLabel="Search patient queue"
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <label
                htmlFor="queue-order-select"
                style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--color-text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                <ArrowUpDown size={14} />
                Queue order:
              </label>
              <select
                id="queue-order-select"
                className="form-select"
                style={{ width: 'auto', minHeight: '44px' }}
                value={orderMode}
                onChange={(e) => {
                  setOrderMode(e.target.value);
                  setPage(1);
                }}
              >
                <option value="staff">Staff-Approved Priority (Active)</option>
                <option value="ai_suggested">AI-Assisted Suggested Review Order (Advisory)</option>
              </select>
            </div>
          </div>

          <div className="filter-pills" role="tablist" aria-label="Queue status filters" style={{ marginBottom: 0 }}>
            {QUEUE_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={activeFilter === f.key}
                className={`filter-pill ${activeFilter === f.key ? 'filter-pill--active' : ''}`}
                onClick={() => {
                  setActiveFilter(f.key);
                  setPage(1);
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {dataLoading && patients.length === 0 ? (
        <div className="card">
          <LoadingSpinner label="Loading live patient queue..." />
        </div>
      ) : (
        <>
          <div className="card queue-table-desktop" style={{ overflow: 'hidden' }}>
            <PatientTable
              patients={paginatedPatients}
              page={safePage}
              totalPages={totalPages}
              onPageChange={setPage}
              onEditCategory={setEditingPatient}
              canAssignPriority={canPrioritise}
              showSuggestedOrder={orderMode === 'ai_suggested'}
              density={preferences.tableDensity}
              onResetFilters={() => {
                setSearch('');
                setActiveFilter('ALL');
                setOrderMode('staff');
                setPage(1);
              }}
            />
          </div>

          <div className="queue-cards-mobile">
            {paginatedPatients.length === 0 ? (
              <div className="card card-body" style={{ textAlign: 'center', color: 'var(--color-text-secondary)' }}>
                No patients match this filter.
              </div>
            ) : (
              paginatedPatients.map((patient) => (
                <PatientCard
                  key={patient.id}
                  patient={patient}
                  reassessIntervals={preferences.reassessIntervals}
                  onEditCategory={setEditingPatient}
                  canAssignPriority={canPrioritise}
                />
              ))
            )}
          </div>
        </>
      )}

      <CategoryEditModal
        patient={editingPatient}
        staffList={staffList}
        isOpen={Boolean(editingPatient)}
        onClose={() => setEditingPatient(null)}
        onSave={assignClinicalPriority}
      />
    </div>
  );
}
