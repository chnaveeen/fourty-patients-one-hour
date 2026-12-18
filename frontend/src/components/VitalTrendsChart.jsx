import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatTimeShort } from '../utils/clinicalHelpers';

export default function VitalTrendsChart({ vitalsHistory }) {
  if (!vitalsHistory || vitalsHistory.length === 0) {
    return (
      <div
        style={{
          padding: '32px 16px',
          textAlign: 'center',
          color: 'var(--color-text-secondary)',
          fontSize: '0.875rem',
        }}
      >
        Record at least one vital sign reading to display trend telemetry.
      </div>
    );
  }

  // Chronological order (oldest -> newest)
  const chartData = [...vitalsHistory]
    .reverse()
    .map((v) => ({
      time: formatTimeShort(v.recordedAt),
      heartRate: v.heartRate,
      systolicBp: v.systolicBp,
      spo2: v.spo2,
      respiratoryRate: v.respiratoryRate,
    }));

  return (
    <div style={{ width: '100%', height: 270 }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
          <XAxis dataKey="time" tick={{ fontSize: 12, fill: '#64748B' }} />
          <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
          <Tooltip
            contentStyle={{
              backgroundColor: '#FFFFFF',
              borderColor: '#E2E8F0',
              borderRadius: '8px',
              fontSize: '13px',
            }}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Line
            type="monotone"
            dataKey="heartRate"
            name="Heart Rate (bpm)"
            stroke="#DC2626"
            strokeWidth={2}
            dot={{ r: 4 }}
            connectNulls={false}
          />
          <Line
            type="monotone"
            dataKey="systolicBp"
            name="Systolic BP (mmHg)"
            stroke="#142B45"
            strokeWidth={2}
            dot={{ r: 4 }}
            connectNulls={false}
          />
          <Line
            type="monotone"
            dataKey="spo2"
            name="SpO2 (%)"
            stroke="#0D9488"
            strokeWidth={2}
            dot={{ r: 4 }}
            connectNulls={false}
          />
          <Line
            type="monotone"
            dataKey="respiratoryRate"
            name="Resp. Rate (/min)"
            stroke="#2563EB"
            strokeWidth={2}
            dot={{ r: 4 }}
            connectNulls={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
