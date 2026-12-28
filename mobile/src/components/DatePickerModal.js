import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ScrollView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BengalCornerFlourish } from './BengalMotifs';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function DatePickerModal({
  visible,
  onClose,
  initialCheckIn,
  initialCheckOut,
  initialGuests = 2,
  initialRooms = 1,
  destinationName = 'Kolkata, West Bengal',
  onConfirm,
}) {
  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  // Default dates: tomorrow and 3 days later
  const defaultIn = useMemo(() => {
    if (initialCheckIn) {
      const d = new Date(initialCheckIn);
      d.setHours(0, 0, 0, 0);
      return d;
    }
    const d = new Date(today);
    d.setDate(d.getDate() + 1);
    return d;
  }, [initialCheckIn, today]);

  const defaultOut = useMemo(() => {
    if (initialCheckOut) {
      const d = new Date(initialCheckOut);
      d.setHours(0, 0, 0, 0);
      return d;
    }
    const d = new Date(defaultIn);
    d.setDate(d.getDate() + 2);
    return d;
  }, [initialCheckOut, defaultIn]);

  const [currentYear, setCurrentYear] = useState(defaultIn.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(defaultIn.getMonth());

  const [startDate, setStartDate] = useState(defaultIn);
  const [endDate, setEndDate] = useState(defaultOut);
  const [selectingState, setSelectingState] = useState('start'); // 'start' | 'end'

  const [guests, setGuests] = useState(initialGuests);
  const [rooms, setRooms] = useState(initialRooms);

  // Month navigation
  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear(currentYear - 1);
    } else {
      setCurrentMonth(currentMonth - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear(currentYear + 1);
    } else {
      setCurrentMonth(currentMonth + 1);
    }
  };

  const isSameDay = (d1, d2) => {
    if (!d1 || !d2) return false;
    return (
      d1.getFullYear() === d2.getFullYear() &&
      d1.getMonth() === d2.getMonth() &&
      d1.getDate() === d2.getDate()
    );
  };

  const isInRange = (date) => {
    if (!startDate || !endDate) return false;
    return date > startDate && date < endDate;
  };

  const handleDatePress = (cellDate) => {
    if (cellDate < today) return; // Prevent selecting past dates

    if (selectingState === 'start' || cellDate < startDate) {
      setStartDate(cellDate);
      // Auto set checkout to next day
      const nextDay = new Date(cellDate);
      nextDay.setDate(nextDay.getDate() + 1);
      setEndDate(nextDay);
      setSelectingState('end');
    } else {
      if (isSameDay(cellDate, startDate)) {
        return;
      }
      setEndDate(cellDate);
      setSelectingState('start');
    }
  };

  const calculateNights = () => {
    if (!startDate || !endDate) return 1;
    const diff = endDate.getTime() - startDate.getTime();
    const nights = Math.ceil(diff / (1000 * 60 * 60 * 24));
    return nights > 0 ? nights : 1;
  };

  const formatSummaryDate = (d) => {
    if (!d) return '';
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${dayNames[d.getDay()]}, ${d.getDate()} ${monthNames[d.getMonth()]}`;
  };

  const formatBottomDateRange = () => {
    if (!startDate || !endDate) return '';
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${startDate.getDate()} – ${endDate.getDate()} ${monthNames[endDate.getMonth()]} ${endDate.getFullYear()} · ${calculateNights()} nights`;
  };

  const formatDateShort = (d) => {
    if (!d) return '';
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${d.getDate()} ${monthNames[d.getMonth()]} ${d.getFullYear()}`;
  };

  const handleApply = () => {
    const nights = calculateNights();
    if (onConfirm) {
      onConfirm({
        checkInDate: startDate,
        checkOutDate: endDate,
        formattedCheckIn: formatDateShort(startDate),
        formattedCheckOut: formatDateShort(endDate),
        guestsCount: guests,
        roomsCount: rooms,
        nightsCount: nights,
        isoCheckIn: startDate.toISOString().split('T')[0],
        isoCheckOut: endDate.toISOString().split('T')[0],
      });
    }
    if (onClose) onClose();
  };

  // Helper to render a specific month card with Monday-first layout
  const renderMonthCard = (year, month, isFirstMonth = false) => {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    // In JS getDay(): 0 is Sunday, 1 is Monday ... 6 is Saturday
    // For Monday-first layout: Monday = 0, Sunday = 6
    const firstDayRaw = new Date(year, month, 1).getDay();
    const firstDayIndex = (firstDayRaw + 6) % 7;

    const calendarCells = [];

    // Empty lead cells
    for (let i = 0; i < firstDayIndex; i++) {
      calendarCells.push(<View key={`empty-${year}-${month}-${i}`} style={styles.dayCell} />);
    }

    // Days in Month
    for (let day = 1; day <= daysInMonth; day++) {
      const cellDate = new Date(year, month, day);
      cellDate.setHours(0, 0, 0, 0);

      const isPast = cellDate < today;
      const isStart = isSameDay(cellDate, startDate);
      const isEnd = isSameDay(cellDate, endDate);
      const inRange = isInRange(cellDate);

      calendarCells.push(
        <TouchableOpacity
          key={`day-${year}-${month}-${day}`}
          activeOpacity={0.7}
          disabled={isPast}
          style={[
            styles.dayCell,
            inRange && styles.dayInRange,
            isStart && styles.dayStartRangeWrap,
            isEnd && styles.dayEndRangeWrap,
          ]}
          onPress={() => handleDatePress(cellDate)}
        >
          <View
            style={[
              styles.dayCircle,
              (isStart || isEnd) && styles.dayCircleSelected,
            ]}
          >
            <Text
              style={[
                styles.dayNumber,
                isPast && styles.dayPastText,
                (isStart || isEnd) && styles.daySelectedText,
                inRange && styles.dayInRangeText,
              ]}
            >
              {day}
            </Text>
            {isPast && <View style={styles.strikeLine} />}
          </View>
        </TouchableOpacity>
      );
    }

    return (
      <View style={styles.monthCard} key={`month-${year}-${month}`}>
        {/* Month Navigation Header */}
        <View style={styles.monthHeader}>
          {isFirstMonth ? (
            <TouchableOpacity style={styles.navArrow} onPress={handlePrevMonth}>
              <Ionicons name="chevron-back" size={20} color="#007A8C" />
            </TouchableOpacity>
          ) : (
            <View style={{ width: 28 }} />
          )}

          <Text style={styles.monthTitle}>
            {MONTH_NAMES[month]} {year}
          </Text>

          {isFirstMonth ? (
            <TouchableOpacity style={styles.navArrow} onPress={handleNextMonth}>
              <Ionicons name="chevron-forward" size={20} color="#007A8C" />
            </TouchableOpacity>
          ) : (
            <View style={{ width: 28 }} />
          )}
        </View>

        {/* Monday First Weekdays Header matching Screenshot 3 */}
        <View style={styles.weekdaysRow}>
          {WEEKDAYS.map((w, idx) => (
            <Text key={idx} style={styles.weekdayText}>
              {w}
            </Text>
          ))}
        </View>

        {/* Days Grid */}
        <View style={styles.calendarGrid}>{calendarCells}</View>

        {/* Legend beneath the first month card matching Screenshot 3 */}
        {isFirstMonth && (
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#CBD5E1' }]} />
              <Text style={styles.legendText}>Unavailable</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#FFD6BA' }]} />
              <Text style={styles.legendText}>Selected stay</Text>
            </View>
          </View>
        )}
      </View>
    );
  };

  // Second month calculations (month after currentMonth)
  const nextMonthNum = (currentMonth + 1) % 12;
  const nextMonthYear = currentMonth === 11 ? currentYear + 1 : currentYear;

  return (
    <Modal visible={visible} animationType="slide" transparent={false}>
      <View style={styles.modalScreen}>
        {/* Subtle decorative background flourish */}
        <BengalCornerFlourish size={140} color="#007A8C" opacity={0.10} />

        <SafeAreaView style={styles.safeArea}>
          {/* Header matching Screenshot 3 */}
          <View style={styles.header}>
            <TouchableOpacity style={styles.backButton} onPress={onClose}>
              <Ionicons name="arrow-back" size={24} color="#0C2340" />
            </TouchableOpacity>

            <View style={styles.headerTitleWrap}>
              <Text style={styles.headerTitle}>Select dates</Text>
              <Text style={styles.headerSubtitle}>{destinationName}</Text>
            </View>

            <View style={{ width: 36 }} />
          </View>

          {/* Subtitle instructions */}
          <Text style={styles.instructionText}>
            Choose your check-in and check-out dates.
          </Text>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            {/* Selected Stay Summary Card matching Screenshot 3 */}
            <View style={styles.staySummaryCard}>
              <View style={styles.datesSummaryRow}>
                {/* Check-in */}
                <View style={styles.dateCol}>
                  <Text style={styles.dateColLabel}>CHECK-IN</Text>
                  <Text style={styles.dateColValue}>{formatSummaryDate(startDate)}</Text>
                </View>

                {/* Check-out */}
                <View style={styles.dateCol}>
                  <Text style={styles.dateColLabel}>CHECK-OUT</Text>
                  <Text style={styles.dateColValue}>{formatSummaryDate(endDate)}</Text>
                </View>
              </View>

              {/* 2 nights pill centered */}
              <View style={styles.nightsBadge}>
                <Text style={styles.nightsBadgeText}>{calculateNights()} nights</Text>
              </View>
            </View>

            {/* First Month Card */}
            {renderMonthCard(currentYear, currentMonth, true)}

            {/* Second Month Card */}
            {renderMonthCard(nextMonthYear, nextMonthNum, false)}
          </ScrollView>

          {/* Fixed Bottom Action Bar matching Screenshot 3 */}
          <View style={styles.bottomBar}>
            <Text style={styles.bottomDateRangeText}>
              {formatBottomDateRange()}
            </Text>
            <TouchableOpacity
              style={styles.applyButton}
              activeOpacity={0.9}
              onPress={handleApply}
            >
              <Text style={styles.applyButtonText}>Apply Dates</Text>
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: 8 }} />
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalScreen: {
    flex: 1,
    backgroundColor: '#FFFBF8',
  },
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 12 : 8,
    paddingBottom: 8,
  },
  backButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: {
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    fontFamily: 'serif',
    color: '#1A1A2E',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
    fontWeight: '500',
  },
  instructionText: {
    textAlign: 'center',
    fontSize: 13,
    color: '#64748B',
    marginBottom: 14,
    paddingHorizontal: 16,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 110,
  },
  staySummaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#FFE8D6',
    shadowColor: '#1A1A2E',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },
  datesSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  dateCol: {
    flex: 1,
  },
  dateColLabel: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  dateColValue: {
    fontSize: 16,
    fontWeight: '800',
    fontFamily: 'serif',
    color: '#1A1A2E',
  },
  nightsBadge: {
    backgroundColor: '#FFF3EB',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 12,
  },
  nightsBadgeText: {
    color: '#FF6A00',
    fontSize: 13,
    fontWeight: '700',
  },
  monthCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#FFE8D6',
    shadowColor: '#1A1A2E',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingHorizontal: 8,
  },
  navArrow: {
    padding: 6,
  },
  monthTitle: {
    fontSize: 17,
    fontWeight: '800',
    fontFamily: 'serif',
    color: '#1A1A2E',
  },
  weekdaysRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 10,
  },
  weekdayText: {
    width: 38,
    textAlign: 'center',
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.28%',
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  dayCircleSelected: {
    backgroundColor: '#FF6A00',
  },
  dayNumber: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1A1A2E',
  },
  daySelectedText: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  dayInRange: {
    backgroundColor: '#FFF3EB',
  },
  dayStartRangeWrap: {
    backgroundColor: '#FFF3EB',
    borderTopLeftRadius: 18,
    borderBottomLeftRadius: 18,
  },
  dayEndRangeWrap: {
    backgroundColor: '#FFF3EB',
    borderTopRightRadius: 18,
    borderBottomRightRadius: 18,
  },
  dayInRangeText: {
    color: '#FF6A00',
    fontWeight: '700',
  },
  dayPastText: {
    color: '#CBD5E1',
  },
  strikeLine: {
    position: 'absolute',
    left: 8,
    right: 8,
    height: 1,
    backgroundColor: '#CBD5E1',
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
    gap: 20,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    marginRight: 6,
  },
  legendText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },
  bottomBar: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 24 : 14,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#FFE8D6',
  },
  bottomDateRangeText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1A1A2E',
    marginBottom: 8,
  },
  applyButton: {
    backgroundColor: '#FF6A00',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    shadowColor: '#FF6A00',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  applyButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
