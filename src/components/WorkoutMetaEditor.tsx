import DatePickerField from './DatePickerField';
import TimeWheelField from './TimeWheelField';

interface Props {
  name?: string;
  onNameChange?: (value: string) => void;
  date: string;
  onDateChange: (value: string) => void;
  time: string;
  onTimeChange: (value: string) => void;
  nameLabel?: string;
  dateLabel?: string;
}

/** Shared lightweight composition for workout identity and scheduling metadata. */
export default function WorkoutMetaEditor({
  name,
  onNameChange,
  date,
  onDateChange,
  time,
  onTimeChange,
  nameLabel = 'Название',
  dateLabel = 'Дата тренировки',
}: Props) {
  return (
    <div className="cf-meta-composition">
      {name !== undefined && onNameChange && (
        <label className="block">
          <span className="sr-only">{nameLabel}</span>
          <input
            type="text"
            value={name}
            onChange={event => onNameChange(event.target.value)}
            className="cf-meta-name"
            placeholder={nameLabel}
          />
        </label>
      )}
      <div className="cf-meta-controls">
        <DatePickerField value={date} onChange={onDateChange} label={dateLabel} className="w-full" />
        <TimeWheelField value={time} onChange={onTimeChange} className="w-full" />
      </div>
    </div>
  );
}
