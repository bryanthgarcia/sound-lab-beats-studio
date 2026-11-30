import React, { useState, useEffect, useRef } from 'react';
import { X, Send, MessageSquare, CheckCheck, Check, ArrowLeft } from 'lucide-react';
import type { ConversationSummary, PrivateMessage, UserAccount } from '../types';
import { apiFetch } from '../utils/api';
import { ArtistBadge } from './ArtistBadge';

interface ChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserAccount | null;
  initialPartner?: {
    id: string;
    name: string;
    alias: string;
    avatar?: string;
    role?: string;
    isOwnerAccount?: boolean;
    manualBadgeTier?: string | null;
    planTier?: string;
  } | null;
  onOpenAuth?: () => void;
  onUnreadChange?: (totalUnread: number) => void;
  onOpenPartnerProfile?: (partner: {
    id: string;
    name: string;
    alias: string;
    avatar?: string;
    role?: string;
    isOwnerAccount?: boolean;
    manualBadgeTier?: string | null;
    planTier?: string;
  }) => void;
}

export const ChatModal: React.FC<ChatModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  initialPartner,
  onOpenAuth,
  onUnreadChange,
  onOpenPartnerProfile,
}) => {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activePartnerId, setActivePartnerId] = useState<string | null>(
    initialPartner?.id || null
  );
  const [messages, setMessages] = useState<PrivateMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const fetchConversations = async () => {
    if (!currentUser) return;
    try {
      const data = await apiFetch<{ conversations: ConversationSummary[]; totalUnread?: number }>('/api/messages');
      setConversations(data.conversations || []);
      if (typeof data.totalUnread === 'number' && onUnreadChange) {
        onUnreadChange(data.totalUnread);
      }
    } catch (err) {
      console.error('Error fetching conversations:', err);
    }
  };

  const fetchMessages = async (partnerId: string) => {
    if (!currentUser) return;
    setLoading(true);
    try {
      const data = await apiFetch<{ messages: PrivateMessage[] }>(
        `/api/messages/${encodeURIComponent(partnerId)}`
      );
      setMessages(data.messages || []);
      setConversations((prev) => {
        const next = prev.map((c) => (c.partnerId === partnerId ? { ...c, unreadCount: 0 } : c));
        if (onUnreadChange) {
          onUnreadChange(next.reduce((sum, item) => sum + item.unreadCount, 0));
        }
        return next;
      });
    } catch (err) {
      console.error('Error fetching messages:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && currentUser) {
      fetchConversations();
      if (initialPartner?.id) {
        setActivePartnerId(initialPartner.id);
        fetchMessages(initialPartner.id);
      } else {
        setActivePartnerId(null);
        setMessages([]);
      }
    }
  }, [isOpen, currentUser, initialPartner?.id]);

  // Polling interval for live chat updates
  useEffect(() => {
    if (!isOpen || !currentUser) return;
    const interval = setInterval(() => {
      fetchConversations();
      if (activePartnerId) {
        apiFetch<{ messages: PrivateMessage[] }>(
          `/api/messages/${encodeURIComponent(activePartnerId)}`
        ).then((res) => {
          if (res.messages) setMessages(res.messages);
        }).catch(() => {});
      }
    }, 4000);
    return () => clearInterval(interval);
  }, [isOpen, currentUser, activePartnerId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  if (!isOpen) return null;

  if (!currentUser) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
        <div className="relative w-full max-w-md rounded-2xl border border-white/10 bg-[#12121A] p-6 text-center space-y-4 shadow-2xl">
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar mensajes"
            className="absolute right-3 top-3 rounded-lg border border-white/10 bg-[#1A1A26] p-1.5 text-[#CBD5E1] hover:text-white hover:border-[#7C3AED] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
          <MessageSquare className="mx-auto h-12 w-12 text-[#7C3AED]" aria-hidden="true" />
          <h2 className="font-display text-xl font-bold text-white">Mensajes Privados</h2>
          <p className="text-sm text-[#94A3B8]">
            Debes iniciar sesión para comunicarte con artistas, compradores y vendedores en Sound Lab Beats.
          </p>
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-10 rounded-xl border border-white/10 bg-[#1A1A26] text-xs font-semibold text-[#CBD5E1] hover:bg-white/5 cursor-pointer"
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onOpenAuth) onOpenAuth();
              }}
              className="flex-1 h-10 rounded-xl bg-[#7C3AED] text-xs font-semibold text-white hover:bg-[#6D28D9] cursor-pointer"
            >
              Iniciar sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activePartner =
    conversations.find((c) => c.partnerId === activePartnerId) ||
    (initialPartner?.id === activePartnerId
      ? {
          partnerId: initialPartner.id,
          partnerName: initialPartner.name,
          partnerAlias: initialPartner.alias,
          partnerAvatar: initialPartner.avatar,
          partnerRole: initialPartner.role || 'comprador',
          partnerBadgeTier: initialPartner.manualBadgeTier,
          partnerPlanTier: initialPartner.planTier,
          isOwnerAccount: initialPartner.isOwnerAccount,
          lastMessage: '',
          lastMessageAt: new Date().toISOString(),
          unreadCount: 0,
        }
      : null);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePartnerId || !inputText.trim() || sending) return;

    const content = inputText.trim();
    setInputText('');
    setSending(true);

    try {
      const res = await apiFetch<{ message: PrivateMessage }>('/api/messages', {
        method: 'POST',
        body: JSON.stringify({
          recipientId: activePartnerId,
          content,
        }),
      });
      if (res.message) {
        setMessages((prev) => [...prev, res.message]);
        fetchConversations();
      }
    } catch (err) {
      console.error('Error sending message:', err);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-2 sm:p-4">
      <div className="flex h-[88vh] w-full max-w-5xl flex-col md:flex-row overflow-hidden rounded-2xl border border-white/10 bg-[#0E0E14] shadow-2xl">
        {/* Left Sidebar: Conversations List */}
        <div
          className={`${
            activePartnerId ? 'hidden md:flex' : 'flex'
          } w-full md:w-80 flex-col border-r border-white/10 bg-[#12121A] shrink-0`}
        >
          <div className="flex items-center justify-between border-b border-white/10 p-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                title="Regresar"
                aria-label="Regresar de mensajes"
                className="rounded-lg border border-white/10 bg-[#171724] p-1.5 text-[#CBD5E1] hover:text-white hover:border-[#7C3AED]/60 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <MessageSquare className="h-5 w-5 text-[#7C3AED]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-white">Mensajes</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              title="Cerrar mensajes"
              aria-label="Cerrar mensajes"
              className="md:hidden rounded-lg border border-white/15 bg-[#191926] p-1.5 text-white hover:border-[#7C3AED] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-white/[0.04]">
            {conversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#94A3B8]">
                Aún no tienes conversaciones privadas. Visita perfiles públicos para enviar un mensaje.
              </div>
            ) : (
              conversations.map((conv) => {
                const isSelected = conv.partnerId === activePartnerId;
                return (
                  <button
                    key={conv.partnerId}
                    type="button"
                    onClick={() => {
                      setActivePartnerId(conv.partnerId);
                      fetchMessages(conv.partnerId);
                    }}
                    className={`w-full flex items-center gap-3 p-3.5 text-left transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#7C3AED]/15 border-l-4 border-[#7C3AED]' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="relative h-11 w-11 rounded-full bg-[#1A1A26] border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                      {conv.partnerAvatar ? (
                        <img
                          src={conv.partnerAvatar}
                          alt={conv.partnerAlias}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="font-display text-xs font-semibold text-[#A78BFA]">
                          {conv.partnerAlias.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="truncate text-xs font-semibold text-white">
                            {conv.partnerAlias}
                          </span>
                          <ArtistBadge
                            isOwnerAccount={conv.isOwnerAccount}
                            role={conv.partnerRole}
                            planTier={conv.partnerPlanTier}
                            manualBadgeTier={conv.partnerBadgeTier}
                            size="xs"
                          />
                        </div>
                        <span className="text-[10px] text-[#64748B] shrink-0 font-mono">
                          {new Date(conv.lastMessageAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="truncate text-xs text-[#94A3B8] pt-0.5">{conv.lastMessage}</p>
                    </div>
                    {conv.unreadCount > 0 && (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#7C3AED] text-[10px] font-bold text-white shrink-0">
                        {conv.unreadCount}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Area: Active Chat Thread */}
        <div
          className={`${
            !activePartnerId ? 'hidden md:flex' : 'flex'
          } flex-1 flex-col bg-[#09090D] h-full overflow-hidden`}
        >
          {activePartner ? (
            <>
              {/* Chat Header */}
              <div className="flex items-center justify-between border-b border-white/10 bg-[#12121A] px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setActivePartnerId(null)}
                    title="Volver a la lista de conversaciones"
                    aria-label="Volver a la lista de conversaciones"
                    className="rounded-lg border border-white/10 bg-[#171724] p-1.5 text-[#CBD5E1] hover:text-white hover:border-[#7C3AED]/60 cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenPartnerProfile) {
                        onOpenPartnerProfile({
                          id: activePartner.partnerId,
                          name: activePartner.partnerName,
                          alias: activePartner.partnerAlias,
                          avatar: activePartner.partnerAvatar,
                          role: activePartner.partnerRole,
                          isOwnerAccount: activePartner.isOwnerAccount,
                          manualBadgeTier: activePartner.partnerBadgeTier,
                          planTier: activePartner.partnerPlanTier,
                        });
                      }
                    }}
                    className="flex items-center gap-3 min-w-0 text-left hover:opacity-90 transition-opacity cursor-pointer"
                    title={`Ver perfil de ${activePartner.partnerAlias}`}
                  >
                    <div className="relative h-10 w-10 rounded-full bg-[#1A1A26] border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                      {activePartner.partnerAvatar ? (
                        <img
                          src={activePartner.partnerAvatar}
                          alt={activePartner.partnerAlias}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="font-display text-xs font-semibold text-[#A78BFA]">
                          {activePartner.partnerAlias.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="truncate font-display text-sm font-semibold text-white hover:text-[#A78BFA] transition-colors">
                          {activePartner.partnerAlias}
                        </h3>
                        <ArtistBadge
                          isOwnerAccount={activePartner.isOwnerAccount}
                          role={activePartner.partnerRole}
                          planTier={activePartner.partnerPlanTier}
                          manualBadgeTier={activePartner.partnerBadgeTier}
                          size="sm"
                        />
                      </div>
                      <p className="text-[11px] text-[#94A3B8]">
                        {activePartner.isOwnerAccount
                          ? 'Creador & Propietario · Ver perfil'
                          : 'Miembro de Sound Lab Beats · Ver perfil'}
                      </p>
                    </div>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  title="Cerrar mensajes"
                  aria-label="Cerrar mensajes"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-[#191926] text-white hover:border-[#7C3AED] hover:bg-[#7C3AED]/20 cursor-pointer shrink-0"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Messages Body */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
                {loading ? (
                  <div className="flex h-full items-center justify-center text-xs text-[#94A3B8]">
                    Cargando conversación...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center p-6 space-y-2">
                    <MessageSquare className="h-10 w-10 text-[#7C3AED]/40" aria-hidden="true" />
                    <p className="text-xs text-[#94A3B8]">
                      Inicia la conversación con {activePartner.partnerAlias}. Envía un mensaje sobre beats, licencias o colaboraciones.
                    </p>
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMe = m.senderId === currentUser.id;
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[75%] sm:max-w-[65%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm leading-relaxed shadow-md ${
                            isMe
                              ? 'bg-[#7C3AED] text-white rounded-br-xs'
                              : 'bg-[#181824] text-[#E2E8F0] border border-white/10 rounded-bl-xs'
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words">{m.content}</p>
                          <div
                            className={`flex items-center justify-end gap-1 pt-1 text-[10px] ${
                              isMe ? 'text-white/80' : 'text-[#94A3B8]'
                            }`}
                          >
                            <span>
                              {new Date(m.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {isMe && (
                              <span>
                                {m.read ? (
                                  <CheckCheck className="h-3 w-3 text-white" />
                                ) : (
                                  <Check className="h-3 w-3 text-white/70" />
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Input Form */}
              <form
                onSubmit={handleSendMessage}
                className="border-t border-white/10 bg-[#12121A] p-3 sm:p-4 flex items-center gap-2.5"
              >
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={`Escribe un mensaje a ${activePartner.partnerAlias}...`}
                  className="flex-1 h-11 rounded-xl border border-white/10 bg-[#09090D] px-4 text-xs sm:text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none focus:ring-1 focus:ring-[#7C3AED]"
                />
                <button
                  type="submit"
                  disabled={!inputText.trim() || sending}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-5 text-xs sm:text-sm font-semibold text-white hover:bg-[#6D28D9] disabled:opacity-50 cursor-pointer shadow-md"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Enviar</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex h-full flex-col">
              <div className="flex items-center justify-between border-b border-white/10 bg-[#12121A] px-4 py-3">
                <span className="text-xs font-medium text-[#94A3B8]">
                  Mensajes privados · Sound Lab Beats
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  title="Cerrar mensajes"
                  aria-label="Cerrar mensajes"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-[#191926] px-2.5 text-xs font-medium text-white hover:border-[#7C3AED] hover:bg-[#7C3AED]/20 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                  <span>Cerrar</span>
                </button>
              </div>
              <div className="flex flex-1 flex-col items-center justify-center p-6 text-center space-y-3">
                <MessageSquare className="h-12 w-12 text-[#7C3AED]/30" aria-hidden="true" />
                <h3 className="font-display text-lg font-semibold text-white">Tus mensajes privados</h3>
                <p className="text-xs text-[#94A3B8] max-w-sm">
                  Selecciona una conversación existente a la izquierda o visita el perfil de cualquier artista para iniciar un chat.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
