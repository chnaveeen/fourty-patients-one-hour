import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  Clock,
  RefreshCw,
  UserPlus,
  Users,
} from 'lucide-react';
import CategoryEditModal from '../components/CategoryEditModal';
import LoadingSpinner from '../components/LoadingSpinner';
import PatientCard from '../components/PatientCard';
import PatientTable from '../components/PatientTable';
import PotentialEmergencyPanel from '../components/PotentialEmergencyPanel';
import StatCard from '../components/StatCard';
import { useApp } from '../hooks/useApp';
import { getPriorityMeta } from '../utils/clinicalHelpers';
import { canAssignClinicalPriority } from '../utils/permissions';

export default function DashboardPage() {
  const {
    currentUser,
    patients,
    staffList,
    notifications,
    metrics,
    preferences,
    dataLoading,
    refreshData,
    assignClinicalPriority,
    acknowledgeNotification,
  } = useApp();
  const navigate = useNavigate();
  const [editingPatient, setEditingPatient] = useState(null);

  const canPrioritise = canAssignClinicalPriority(currentUser?.role);

  const currentQueuePreview = useMemo(() => {
    return [...patients]
      .sort((a, b) => {
        const aDone = a.reviewStatus === 'Completed' ? 1 : 0;
        const bDone = b.reviewStatus === 'Completed' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;

        const aMeta = getPriorityMeta(a.clinicalPriority);
        const bMeta = getPriorityMeta(b.clinicalPriority);
        const aTier = aMeta.rank === 1 ? 1 : aMeta.rank === 0 ? 2 : aMeta.rank + 1;
        const bTier = bMeta.rank === 1 ? 1 : bMeta.rank === 0 ? 2 : bMeta.rank + 1;
        if (aTier !== bTier) return aTier - bTier;

        return new Date(a.arrivalTime).getTime() - new Date(b.arrivalTime).getTime();
      })
      .slice(0, 8);
  }, [patients]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Hospital Casualty Dashboard</h2>
          <p className="page-description">
            Live clinical queue status, potential emergency warnings, and staff priority coordination.
          </p>
        </div>

        <div className="page-actions">
          <button type="button" className="btn btn-outline" onClick={refreshData}>
            <RefreshCw size={16} />
            Refresh
          </button>
          <Link to="/register" className="btn btn-secondary">
            <UserPlus size={16} />
            Register Patient
          </Link>
        </div>
      </div>

      {/* Dedicated Potential Emergency Warnings Section */}
      <PotentialEmergencyPanel
        patients={patients}
        notifications={notifications}
        canAssignPriority={canPrioritise}
        onEditPriority={setEditingPatient}
        onAcknowledgeNotification={acknowledgeNotification}
      />

      {dataLoading && patients.length === 0 ? (
        <div className="card" style={{ marginBottom: '18px' }}>
          <LoadingSpinner label="Loading live hospital records..." />
        </div>
      ) : null}

      {/* Exact 5 Live Summary Metrics */}
      <section className="kpi-grid" aria-label="Hospital dashboard metrics">
        <StatCard
          label="Total registered patients"
          value={metrics.totalPatients}
          helper="Active records"
          icon={Users}
          tone="navy"
          onClick={() => navigate('/queue')}
        />
        <StatCard
          label="Patients awaiting assessment"
          value={metrics.awaitingAssessment}
          helper="Priority unassigned"
          icon={ClipboardList}
          tone="amber"
          onClick={() => navigate('/queue?filter=AWAITING')}
        />
        <StatCard
          label="Patients currently under review"
          value={metrics.underReview}
          helper="Active clinician care"
          icon={Activity}
          tone="teal"
          onClick={() => navigate('/queue?filter=IN_PROGRESS')}
        />
        <StatCard
          label="Patients requiring reassessment"
          value={metrics.reassessmentRequired}
          helper="Due or approaching window"
          icon={Clock}
          tone="red"
          onClick={() => navigate('/queue?filter=REASSESSMENT_DUE')}
        />
        <StatCard
          label="Completed patient records"
          value={metrics.completedRecords}
          helper="Ready for discharge / transfer"
          icon={CheckCircle2}
          tone="teal"
          onClick={() => navigate('/queue?filter=COMPLETED')}
        />
      </section>

      {/* Current Patient Queue */}
      <section className="card" style={{ overflow: 'hidden' }}>
        <div className="card-header">
          <div>
            <h3 className="card-title">Current Patient Queue</h3>
            <p className="card-subtitle">
              Ordered by staff-approved clinical priority and arrival time
            </p>
          </div>
          <Link to="/queue" className="btn btn-outline btn-sm">
            Open Full Queue ({metrics.totalPatients})
          </Link>
        </div>

        <div className="queue-table-desktop">
          <PatientTable
            patients={currentQueuePreview}
            page={1}
            totalPages={1}
            onPageChange={() => {}}
            onEditCategory={setEditingPatient}
            canAssignPriority={canPrioritise}
            density={preferences.tableDensity}
          />
        </div>

        <div className="card-body queue-cards-mobile">
          {currentQueuePreview.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--color-text-secondary)', fontSize: '0.9rem' }}>
              No active patients in the queue.
            </p>
          ) : (
            currentQueuePreview.map((patient) => (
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
      </section>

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
