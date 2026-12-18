import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ShieldAlert, UserPlus } from 'lucide-react';
import CategoryEditModal from '../components/CategoryEditModal';
import FilterPanel from '../components/FilterPanel';
import LoadingSpinner from '../components/LoadingSpinner';
import PatientCard from '../components/PatientCard';
import PatientTable from '../components/PatientTable';
import SearchBar from '../components/SearchBar';
import { useApp } from '../hooks/useApp';
import {
  REVIEW_CATEGORY_META,
  getMissingPatientFields,
  getReassessmentStatus,
} from '../utils/clinicalHelpers';

const PAGE_SIZE = 7;

export default function PatientQueuePage() {
  const { patients, staffList, preferences, updateReviewCategory, dataLoading } = useApp();
  const [searchParams] = useSearchParams();

  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(() => ({
    category: searchParams.get('category') || 'ALL',
    reassessment: searchParams.get('reassessment') || 'ALL',
    missingOnly: searchParams.get('missing') === '1',
    staff: 'ALL',
  }));
  const [sortField, setSortField] = useState('reviewCategory');
  const [sortDir, setSortDir] = useState('asc');
  const [page, setPage] = useState(1);
  const [editingPatient, setEditingPatient] = useState(null);

  useEffect(() => {
    const cat = searchParams.get('category');
    const missing = searchParams.get('missing');
    if (cat || missing) {
      setFilters((prev) => ({
        ...prev,
        category: cat || prev.category,
        missingOnly: missing === '1' ? true : prev.missingOnly,
      }));
    }
  }, [searchParams]);

  const filteredAndSorted = useMemo(() => {
    const nowMs = Date.now();
    const q = search.trim().toLowerCase();

    const list = patients.filter((p) => {
      if (q) {
        const matchesQuery =
          p.id.toLowerCase().includes(q) ||
          (p.chiefComplaint || '').toLowerCase().includes(q) ||
          (p.assignedStaff || '').toLowerCase().includes(q) ||
          (p.symptoms || []).some((s) => s.toLowerCase().includes(q));
        if (!matchesQuery) return false;
      }

      if (filters.category !== 'ALL' && p.reviewCategory !== filters.category) {
        return false;
      }

      if (filters.missingOnly && getMissingPatientFields(p).length === 0) {
        return false;
      }

      if (filters.staff === 'UNASSIGNED' && p.assignedStaff) {
        return false;
      }
      if (filters.staff !== 'ALL' && filters.staff !== 'UNASSIGNED' && p.assignedStaff !== filters.staff) {
        return false;
      }

      if (filters.reassessment !== 'ALL') {
        const r = getReassessmentStatus(p, nowMs, preferences.reassessIntervals);
        if (r.status !== filters.reassessment) return false;
      }

      return true;
    });

    list.sort((a, b) => {
      let comparison = 0;
      if (sortField === 'id') {
        comparison = a.id.localeCompare(b.id);
      } else if (sortField === 'age') {
        comparison = (a.age ?? -1) - (b.age ?? -1);
      } else if (sortField === 'arrivalTime') {
        comparison = new Date(a.arrivalTime).getTime() - new Date(b.arrivalTime).getTime();
      } else if (sortField === 'lastReassessmentAt') {
        const aTime = a.lastReassessmentAt ? new Date(a.lastReassessmentAt).getTime() : 0;
        const bTime = b.lastReassessmentAt ? new Date(b.lastReassessmentAt).getTime() : 0;
        comparison = aTime - bTime;
      } else if (sortField === 'reviewCategory') {
        const rankA = REVIEW_CATEGORY_META[a.reviewCategory]?.rank ?? 9;
        const rankB = REVIEW_CATEGORY_META[b.reviewCategory]?.rank ?? 9;
        comparison = rankA - rankB;
      }
      return sortDir === 'asc' ? comparison : -comparison;
    });

    return list;
  }, [patients, search, filters, sortField, sortDir, preferences.reassessIntervals]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedPatients = filteredAndSorted.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
    setPage(1);
  };

  const resetFilters = () => {
    setSearch('');
    setFilters({ category: 'ALL', reassessment: 'ALL', missingOnly: false, staff: 'ALL' });
    setPage(1);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Patient Queue</h2>
          <p className="page-description">
            Showing {filteredAndSorted.length} of {patients.length} active patients.
          </p>
        </div>

        <div className="page-actions">
          <Link to="/register" className="btn btn-secondary">
            <UserPlus size={16} />
            Register Patient
          </Link>
        </div>
      </div>

      <div className="alert alert--info" style={{ marginBottom: '16px', padding: '10px 14px' }}>
        <ShieldAlert size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
        <span>
          Staff review categories are workflow labels only. Updating a category requires an audit reason. Missing vital signs or history items are flagged explicitly and never treated as normal.
        </span>
      </div>

      <div className="card" style={{ overflow: 'hidden' }}>
        <div className="card-header">
          <div style={{ width: '360px', maxWidth: '100%' }}>
            <SearchBar
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              placeholder="Filter by ID, complaint, symptom, or staff..."
              ariaLabel="Filter patient queue"
            />
          </div>
          <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }} className="tabular-nums">
            {filteredAndSorted.length} result{filteredAndSorted.length === 1 ? '' : 's'}
          </div>
        </div>

        <FilterPanel
          filters={filters}
          onChange={(next) => {
            setFilters(next);
            setPage(1);
          }}
          onReset={resetFilters}
          staffOptions={staffList}
        />

        {/* Desktop & Laptop High-Readability Table */}
        <div className="queue-table-desktop">
          {dataLoading && patients.length === 0 ? (
            <LoadingSpinner label="Loading active patient queue..." />
          ) : (
            <PatientTable
              patients={paginatedPatients}
              sortField={sortField}
              sortDir={sortDir}
              onSort={handleSort}
              page={safePage}
              totalPages={totalPages}
              onPageChange={setPage}
              onEditCategory={(p) => setEditingPatient(p)}
              reassessIntervals={preferences.reassessIntervals}
              density={preferences.tableDensity}
              onResetFilters={resetFilters}
            />
          )}
        </div>

        {/* Tablet & Mobile Card Layout */}
        <div className="queue-cards-mobile" style={{ padding: '14px' }}>
          {paginatedPatients.length === 0 ? (
            <div style={{ padding: '24px', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
              No patients match your current filters.{' '}
              <button type="button" className="btn btn-outline btn-sm" onClick={resetFilters} style={{ marginLeft: '8px' }}>
                Reset
              </button>
            </div>
          ) : (
            paginatedPatients.map((patient) => (
              <PatientCard
                key={patient.id}
                patient={patient}
                reassessIntervals={preferences.reassessIntervals}
                onEditCategory={(p) => setEditingPatient(p)}
              />
            ))
          )}
        </div>
      </div>

      <CategoryEditModal
        patient={editingPatient}
        isOpen={Boolean(editingPatient)}
        onClose={() => setEditingPatient(null)}
        onSave={updateReviewCategory}
      />
    </div>
  );
}
