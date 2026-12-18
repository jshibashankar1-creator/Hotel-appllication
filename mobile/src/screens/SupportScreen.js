import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  SafeAreaView,
  StatusBar,
  Modal,
  ScrollView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { mobileApi } from '../services/api';

const TICKET_CATEGORIES = ['Booking', 'Payment', 'Hotel', 'Food', 'Other'];

function formatTicketDate(value) {
  if (!value) return 'Just now';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getStatusMeta(status, isDark) {
  const normalized = String(status || 'open').toLowerCase();
  if (normalized === 'resolved' || normalized === 'closed') {
    return {
      label: normalized === 'closed' ? 'Closed' : 'Resolved',
      bg: isDark ? 'rgba(34, 197, 94, 0.16)' : '#DCFCE7',
      border: isDark ? 'rgba(34, 197, 94, 0.35)' : '#BBF7D0',
      text: isDark ? '#4ADE80' : '#15803D',
    };
  }
  if (normalized === 'in_progress') {
    return {
      label: 'In Progress',
      bg: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7',
      border: isDark ? 'rgba(245, 158, 11, 0.35)' : '#FDE68A',
      text: isDark ? '#FBBF24' : '#B45309',
    };
  }
  return {
    label: 'Open',
    bg: isDark ? 'rgba(255, 106, 0, 0.18)' : '#FFF3EB',
    border: isDark ? 'rgba(255, 106, 0, 0.38)' : '#FFD6BA',
    text: isDark ? '#FB923C' : '#EA580C',
  };
}

export default function SupportScreen({ route, navigation }) {
  const { isDark } = useTheme();
  const defaultRef = route.params?.bookingRef || '';

  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const [showCreate, setShowCreate] = useState(false);

  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Booking');
  const [bookingRef, setBookingRef] = useState(defaultRef);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const [formError, setFormError] = useState(null);
  const [successBanner, setSuccessBanner] = useState(null);

  const [selectedTicket, setSelectedTicket] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [replySending, setReplySending] = useState(false);
  const [replyError, setReplyError] = useState(null);

  const fetchTickets = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      setFetchError(null);
      const res = await mobileApi.getMyTickets();
      if (res?.success) {
        setTickets(Array.isArray(res.tickets) ? res.tickets : []);
      } else {
        setFetchError(res?.message || 'Unable to load support tickets.');
      }
    } catch (err) {
      setFetchError(err?.message || 'Unable to load support tickets.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTickets();
    const unsubscribe = navigation?.addListener?.('focus', () => {
      fetchTickets({ silent: true });
    });
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [navigation, fetchTickets]);

  const handleBack = () => {
    if (navigation?.canGoBack?.()) {
      navigation.goBack();
    } else {
      navigation?.navigate?.('MainTabs', { screen: 'Profile' });
    }
  };

  const resetForm = () => {
    setSubject('');
    setCategory('Booking');
    setBookingRef(defaultRef);
    setMessage('');
    setFormError(null);
  };

  const handleCancelForm = () => {
    setShowCreate(false);
    setFormError(null);
  };

  const handleCreateTicket = async () => {
    if (submittingRef.current) return;

    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();
    const cleanBookingRef = bookingRef.trim();

    if (!cleanSubject) {
      setFormError('Please enter a subject for your inquiry.');
      return;
    }
    if (!cleanMessage) {
      setFormError('Please describe your issue so our concierge can assist.');
      return;
    }

    if (!mobileApi.token) {
      setFormError('Please sign in to submit a support ticket.');
      return;
    }

    setFormError(null);
    setSuccessBanner(null);
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const res = await mobileApi.createTicket({
        subject: cleanSubject,
        category,
        booking_id: cleanBookingRef || undefined,
        message: cleanMessage,
      });

      if (!res?.success || !res?.ticket) {
        throw new Error(res?.message || 'Failed to submit support ticket.');
      }

      setTickets((prev) => {
        const filtered = prev.filter((t) => t.id !== res.ticket.id);
        return [res.ticket, ...filtered];
      });
      resetForm();
      setShowCreate(false);
      setSuccessBanner(
        `Ticket ${res.ticket.ticket_code || res.ticket.id} submitted! Our concierge team has received your request.`
      );
      fetchTickets({ silent: true });
    } catch (err) {
      setFormError(err?.message || 'Failed to submit ticket. Please try again.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSendReply = async () => {
    if (!selectedTicket || replySending) return;
    const cleanReply = replyText.trim();
    if (!cleanReply) {
      setReplyError('Please enter a message before sending.');
      return;
    }

    setReplyError(null);
    setReplySending(true);
    try {
      const res = await mobileApi.replyTicket(selectedTicket.id, cleanReply);
      if (!res?.success || !res?.ticket) {
        throw new Error(res?.message || 'Failed to send reply.');
      }
      setSelectedTicket(res.ticket);
      setTickets((prev) =>
        prev.map((t) => (t.id === res.ticket.id ? res.ticket : t))
      );
      setReplyText('');
    } catch (err) {
      setReplyError(err?.message || 'Failed to send reply.');
    } finally {
      setReplySending(false);
    }
  };

  const bgMain = isDark ? '#0F1115' : '#FFFBF8';
  const surface = isDark ? '#181C24' : '#FFFFFF';
  const surfaceSubtle = isDark ? '#202632' : '#FFF3EB';
  const borderCol = isDark ? '#2A303A' : '#FFE8D6';
  const inputBg = isDark ? '#11151C' : '#F8FAFC';
  const inputBorder = isDark ? '#2F3744' : '#E2E8F0';
  const textPrimary = isDark ? '#F8FAFC' : '#1A1A2E';
  const textMuted = isDark ? '#94A3B8' : '#64748B';

  const renderHeaderCard = () => (
    <View style={styles.topSectionWrap}>
      {/* Support Hero Card */}
      <View style={[styles.supportHeroCard, { backgroundColor: surface, borderColor: borderCol }]}>
        <View style={styles.supportHeroRow}>
          <View style={[styles.headsetBadge, { backgroundColor: surfaceSubtle, borderColor: isDark ? '#3B281B' : '#FFD6BA' }]}>
            <Ionicons name="headset-outline" size={24} color="#FF6A00" />
          </View>
          <View style={styles.supportHeroTextWrap}>
            <Text style={[styles.supportHeroTitle, { color: textPrimary }]}>
              How can we help you?
            </Text>
            <Text style={[styles.supportHeroSub, { color: textMuted }]}>
              Our concierge team is available 24/7.
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={[
            styles.createTicketBtn,
            showCreate && { backgroundColor: isDark ? '#28303D' : '#FFF3EB', borderWidth: 1, borderColor: '#FF6A00' },
          ]}
          activeOpacity={0.85}
          onPress={() => {
            setFormError(null);
            setShowCreate((prev) => !prev);
          }}
        >
          <Ionicons
            name={showCreate ? 'close-circle-outline' : 'add-circle-outline'}
            size={18}
            color={showCreate ? '#FF6A00' : '#FFFFFF'}
            style={{ marginRight: 8 }}
          />
          <Text
            style={[
              styles.createTicketBtnText,
              showCreate && { color: '#FF6A00' },
            ]}
          >
            {showCreate ? 'Close Ticket Form' : 'Create New Ticket'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Success Feedback Banner */}
      {successBanner ? (
        <View
          style={[
            styles.feedbackBanner,
            {
              backgroundColor: isDark ? 'rgba(34, 197, 94, 0.14)' : '#F0FDF4',
              borderColor: isDark ? 'rgba(34, 197, 94, 0.35)' : '#BBF7D0',
            },
          ]}
        >
          <Ionicons name="checkmark-circle" size={18} color={isDark ? '#4ADE80' : '#16A34A'} style={{ marginRight: 8 }} />
          <Text style={[styles.feedbackText, { color: isDark ? '#86EFAC' : '#166534' }]}>
            {successBanner}
          </Text>
        </View>
      ) : null}

      {/* New Ticket Form */}
      {showCreate ? (
        <View style={[styles.formCard, { backgroundColor: surface, borderColor: borderCol }]}>
          <Text style={[styles.formSectionTitle, { color: textPrimary }]}>
            New Concierge Request
          </Text>
          <Text style={[styles.formSectionSub, { color: textMuted }]}>
            Share details below and we will respond promptly.
          </Text>

          {formError ? (
            <View
              style={[
                styles.errorBox,
                {
                  backgroundColor: isDark ? 'rgba(239, 68, 68, 0.15)' : '#FEF2F2',
                  borderColor: isDark ? 'rgba(239, 68, 68, 0.35)' : '#FECACA',
                },
              ]}
            >
              <Ionicons name="alert-circle" size={16} color={isDark ? '#F87171' : '#DC2626'} style={{ marginRight: 8 }} />
              <Text style={[styles.errorText, { color: isDark ? '#FCA5A5' : '#B91C1C' }]}>
                {formError}
              </Text>
            </View>
          ) : null}

          <Text style={[styles.inputLabel, { color: textPrimary }]}>Subject *</Text>
          <TextInput
            style={[styles.input, { backgroundColor: inputBg, borderColor: inputBorder, color: textPrimary }]}
            value={subject}
            onChangeText={(val) => {
              setSubject(val);
              if (formError) setFormError(null);
            }}
            placeholder="e.g. Early check-in or airport transfer"
            placeholderTextColor={textMuted}
            editable={!submitting}
          />

          <Text style={[styles.inputLabel, { color: textPrimary }]}>Category</Text>
          <View style={styles.categoryRow}>
            {TICKET_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  style={[
                    styles.categoryChip,
                    {
                      backgroundColor: active ? '#FF6A00' : inputBg,
                      borderColor: active ? '#FF6A00' : inputBorder,
                    },
                  ]}
                  activeOpacity={0.8}
                  disabled={submitting}
                  onPress={() => setCategory(cat)}
                >
                  <Text
                    style={[
                      styles.categoryChipText,
                      { color: active ? '#FFFFFF' : textMuted },
                    ]}
                  >
                    {cat}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.inputLabel, { color: textPrimary }]}>Booking ID (Optional)</Text>
          <TextInput
            style={[styles.input, { backgroundColor: inputBg, borderColor: inputBorder, color: textPrimary }]}
            value={bookingRef}
            onChangeText={setBookingRef}
            placeholder="e.g. BK-1024"
            placeholderTextColor={textMuted}
            editable={!submitting}
          />

          <Text style={[styles.inputLabel, { color: textPrimary }]}>Describe your issue *</Text>
          <TextInput
            style={[
              styles.input,
              styles.textArea,
              { backgroundColor: inputBg, borderColor: inputBorder, color: textPrimary },
            ]}
            value={message}
            onChangeText={(val) => {
              setMessage(val);
              if (formError) setFormError(null);
            }}
            multiline
            numberOfLines={4}
            placeholder="How can our VIP concierge team assist you today?"
            placeholderTextColor={textMuted}
            editable={!submitting}
          />

          <View style={styles.formActionsRow}>
            <TouchableOpacity
              style={[
                styles.cancelFormBtn,
                { backgroundColor: inputBg, borderColor: inputBorder },
              ]}
              activeOpacity={0.8}
              disabled={submitting}
              onPress={handleCancelForm}
            >
              <Text style={[styles.cancelFormBtnText, { color: textPrimary }]}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.submitBtn, submitting && styles.btnDisabled]}
              activeOpacity={0.85}
              disabled={submitting}
              onPress={handleCreateTicket}
            >
              {submitting ? (
                <View style={styles.submittingRow}>
                  <ActivityIndicator color="#FFFFFF" size="small" style={{ marginRight: 8 }} />
                  <Text style={styles.submitBtnText}>Submitting...</Text>
                </View>
              ) : (
                <Text style={styles.submitBtnText}>Submit Ticket</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      <View style={styles.ticketsSectionHeader}>
        <Text style={[styles.ticketsSectionTitle, { color: textPrimary }]}>
          Your Concierge Tickets
        </Text>
        <Text style={[styles.ticketsCountText, { color: textMuted }]}>
          {tickets.length} {tickets.length === 1 ? 'ticket' : 'tickets'}
        </Text>
      </View>

      {fetchError ? (
        <View
          style={[
            styles.errorBox,
            {
              backgroundColor: isDark ? 'rgba(239, 68, 68, 0.15)' : '#FEF2F2',
              borderColor: isDark ? 'rgba(239, 68, 68, 0.35)' : '#FECACA',
              marginBottom: 12,
            },
          ]}
        >
          <Ionicons name="alert-circle" size={16} color={isDark ? '#F87171' : '#DC2626'} style={{ marginRight: 8 }} />
          <Text style={[styles.errorText, { color: isDark ? '#FCA5A5' : '#B91C1C', flex: 1 }]}>
            {fetchError}
          </Text>
          <TouchableOpacity onPress={() => fetchTickets()}>
            <Text style={{ color: '#FF6A00', fontWeight: '700', fontSize: 12 }}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );

  const renderTicketCard = ({ item }) => {
    const statusMeta = getStatusMeta(item.status, isDark);
    const messages = Array.isArray(item.messages) ? item.messages : [];
    const latestAdminMsg = [...messages].reverse().find((m) => m.sender === 'admin');
    const latestMsg = latestAdminMsg || messages[messages.length - 1];

    return (
      <View style={[styles.ticketCard, { backgroundColor: surface, borderColor: borderCol }]}>
        <View style={styles.ticketTopRow}>
          <View style={styles.ticketIdRow}>
            <Text style={styles.ticketCode}>{item.ticket_code || item.id}</Text>
            <View style={[styles.catBadge, { backgroundColor: surfaceSubtle }]}>
              <Text style={styles.catBadgeText}>{item.category || 'Other'}</Text>
            </View>
          </View>
          <View
            style={[
              styles.statusBadge,
              { backgroundColor: statusMeta.bg, borderColor: statusMeta.border },
            ]}
          >
            <Text style={[styles.statusText, { color: statusMeta.text }]}>
              {statusMeta.label}
            </Text>
          </View>
        </View>

        <Text style={[styles.ticketSubject, { color: textPrimary }]} numberOfLines={2}>
          {item.subject}
        </Text>

        <View style={styles.ticketMetaRow}>
          <Ionicons name="calendar-outline" size={13} color={textMuted} style={{ marginRight: 5 }} />
          <Text style={[styles.ticketMetaText, { color: textMuted }]}>
            {formatTicketDate(item.created_at || item.createdAt)}
          </Text>
          {item.booking_code ? (
            <>
              <Text style={[styles.metaDot, { color: textMuted }]}>•</Text>
              <Text style={[styles.ticketMetaText, { color: textMuted }]}>
                Booking {item.booking_code}
              </Text>
            </>
          ) : null}
        </View>

        {latestMsg ? (
          <View
            style={[
              styles.latestReplyBox,
              {
                backgroundColor: isDark ? '#11151C' : '#F8FAFC',
                borderColor: inputBorder,
              },
            ]}
          >
            <Text style={[styles.latestReplySender, { color: latestAdminMsg ? '#FF6A00' : textMuted }]}>
              {latestAdminMsg ? 'Concierge Response' : 'Your Message'}
            </Text>
            <Text style={[styles.latestReplyText, { color: textPrimary }]} numberOfLines={2}>
              {latestMsg.text}
            </Text>
          </View>
        ) : null}

        <TouchableOpacity
          style={[
            styles.viewDetailsBtn,
            { borderColor: isDark ? '#334155' : '#FFD6BA', backgroundColor: surfaceSubtle },
          ]}
          activeOpacity={0.8}
          onPress={() => {
            setReplyText('');
            setReplyError(null);
            setSelectedTicket(item);
          }}
        >
          <Text style={styles.viewDetailsText}>View Details</Text>
          <Ionicons name="chevron-forward" size={15} color="#FF6A00" />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: bgMain }]}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={surface}
      />

      {/* Screen Header */}
      <View style={[styles.header, { backgroundColor: surface, borderBottomColor: borderCol }]}>
        <TouchableOpacity
          style={[
            styles.backBtn,
            {
              backgroundColor: isDark ? '#11151C' : '#FFF3EB',
              borderColor: isDark ? '#2A303A' : '#FFD6BA',
            },
          ]}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={handleBack}
        >
          <Ionicons name="arrow-back" size={20} color={textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerTextWrap}>
          <Text style={[styles.headerTitle, { color: textPrimary }]} numberOfLines={1}>
            24/7 VIP Concierge
          </Text>
          <Text style={[styles.headerSub, { color: textMuted }]} numberOfLines={1}>
            We're here to help, anytime.
          </Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color="#FF6A00" />
          <Text style={[styles.loadingText, { color: textMuted }]}>Loading your concierge requests...</Text>
        </View>
      ) : (
        <FlatList
          data={tickets}
          keyExtractor={(item) => String(item.id || item.ticket_code)}
          ListHeaderComponent={renderHeaderCard}
          renderItem={renderTicketCard}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={[styles.emptyCard, { backgroundColor: surface, borderColor: borderCol }]}>
              <View style={[styles.emptyIconCircle, { backgroundColor: surfaceSubtle }]}>
                <Ionicons name="chatbubbles-outline" size={28} color="#FF6A00" />
              </View>
              <Text style={[styles.emptyTitle, { color: textPrimary }]}>No Support Tickets Yet</Text>
              <Text style={[styles.emptySubtitle, { color: textMuted }]}>
                Need help with a stay, payment, or dining order? Tap "Create New Ticket" above.
              </Text>
            </View>
          }
        />
      )}

      {/* Ticket Details & Reply Modal */}
      <Modal
        visible={Boolean(selectedTicket)}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedTicket(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: surface, borderColor: borderCol }]}>
            <View style={[styles.modalHeader, { borderBottomColor: borderCol }]}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={styles.ticketCode}>
                  {selectedTicket?.ticket_code || selectedTicket?.id}
                </Text>
                <Text style={[styles.modalTitle, { color: textPrimary }]} numberOfLines={2}>
                  {selectedTicket?.subject}
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.modalCloseBtn, { backgroundColor: inputBg }]}
                onPress={() => setSelectedTicket(null)}
              >
                <Ionicons name="close" size={20} color={textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalMessagesScroll} showsVerticalScrollIndicator={false}>
              {(selectedTicket?.messages || []).map((m, idx) => {
                const isAdmin = m.sender === 'admin';
                return (
                  <View
                    key={idx}
                    style={[
                      styles.threadBubble,
                      isAdmin
                        ? [styles.threadAdmin, { backgroundColor: inputBg, borderColor: inputBorder }]
                        : styles.threadCustomer,
                    ]}
                  >
                    <Text style={[styles.threadSender, { color: isAdmin ? '#FF6A00' : 'rgba(255,255,255,0.85)' }]}>
                      {isAdmin ? 'VIP Concierge' : 'You'}
                    </Text>
                    <Text style={[styles.threadText, { color: isAdmin ? textPrimary : '#FFFFFF' }]}>
                      {m.text}
                    </Text>
                    <Text style={[styles.threadTime, { color: isAdmin ? textMuted : 'rgba(255,255,255,0.75)' }]}>
                      {m.time || ''}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>

            {replyError ? (
              <Text style={[styles.replyErrorText, { color: isDark ? '#FCA5A5' : '#DC2626' }]}>
                {replyError}
              </Text>
            ) : null}

            <View style={[styles.replyRow, { borderTopColor: borderCol }]}>
              <TextInput
                style={[styles.replyInput, { backgroundColor: inputBg, borderColor: inputBorder, color: textPrimary }]}
                value={replyText}
                onChangeText={(v) => {
                  setReplyText(v);
                  if (replyError) setReplyError(null);
                }}
                placeholder="Write a follow-up message..."
                placeholderTextColor={textMuted}
                editable={!replySending}
              />
              <TouchableOpacity
                style={[styles.replySendBtn, replySending && styles.btnDisabled]}
                disabled={replySending}
                onPress={handleSendReply}
              >
                {replySending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="send" size={16} color="#FFFFFF" />
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 10 : 12,
    paddingBottom: 14,
    paddingHorizontal: 18,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 40,
    height: 40,
    minWidth: 40,
    minHeight: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  headerTextWrap: { flex: 1 },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    fontFamily: 'serif',
    letterSpacing: -0.3,
  },
  headerSub: {
    fontSize: 12.5,
    marginTop: 2,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 13,
  },
  listContent: {
    padding: 16,
    paddingBottom: 40,
  },
  topSectionWrap: {
    marginBottom: 4,
  },
  supportHeroCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  supportHeroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  headsetBadge: {
    width: 48,
    height: 48,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  supportHeroTextWrap: { flex: 1 },
  supportHeroTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  supportHeroSub: {
    fontSize: 13,
    marginTop: 3,
  },
  createTicketBtn: {
    backgroundColor: '#FF6A00',
    borderRadius: 14,
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  createTicketBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
  },
  feedbackText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  formCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    marginBottom: 18,
  },
  formSectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  formSectionSub: {
    fontSize: 12.5,
    marginTop: 2,
    marginBottom: 14,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
  },
  inputLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    marginBottom: 12,
  },
  textArea: {
    minHeight: 92,
    textAlignVertical: 'top',
  },
  categoryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  categoryChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
  },
  categoryChipText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  formActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  cancelFormBtn: {
    minWidth: 92,
    height: 46,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  cancelFormBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  submitBtn: {
    flex: 1,
    height: 46,
    backgroundColor: '#FF6A00',
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  submittingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: {
    opacity: 0.65,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
  },
  ticketsSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    marginTop: 4,
  },
  ticketsSectionTitle: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  ticketsCountText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  emptyCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 28,
    alignItems: 'center',
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  ticketCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
  },
  ticketTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  ticketIdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    marginRight: 8,
  },
  ticketCode: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FF6A00',
  },
  catBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  catBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FF6A00',
  },
  statusBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  ticketSubject: {
    fontSize: 15.5,
    fontWeight: '800',
    lineHeight: 21,
  },
  ticketMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  ticketMetaText: {
    fontSize: 12,
  },
  metaDot: {
    marginHorizontal: 6,
    fontSize: 12,
  },
  latestReplyBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  latestReplySender: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 2,
  },
  latestReplyText: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  viewDetailsBtn: {
    marginTop: 12,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  viewDetailsText: {
    color: '#FF6A00',
    fontSize: 13,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 17, 21, 0.6)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    maxHeight: '82%',
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 18,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalMessagesScroll: {
    padding: 16,
    maxHeight: 360,
  },
  threadBubble: {
    padding: 12,
    borderRadius: 14,
    marginBottom: 10,
    maxWidth: '88%',
  },
  threadCustomer: {
    alignSelf: 'flex-end',
    backgroundColor: '#FF6A00',
  },
  threadAdmin: {
    alignSelf: 'flex-start',
    borderWidth: 1,
  },
  threadSender: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 3,
  },
  threadText: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  threadTime: {
    fontSize: 10.5,
    marginTop: 4,
  },
  replyErrorText: {
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 16,
    marginBottom: 6,
  },
  replyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  replyInput: {
    flex: 1,
    height: 42,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 13.5,
  },
  replySendBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FF6A00',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
