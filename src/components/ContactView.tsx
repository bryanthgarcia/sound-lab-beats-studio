import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  Headphones,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Send,
} from 'lucide-react';
import type { CompanyContactConfig, PlatformSettings } from '../types';
import { apiFetch } from '../utils/api';

interface ContactViewProps {
  settings?: PlatformSettings | null;
  publicContacts?: Partial<CompanyContactConfig> | null;
}

export const ContactView: React.FC<ContactViewProps> = ({
  settings,
  publicContacts,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('Cotización de producción personalizada');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim()) return;
    setSending(true);
    try {
      await apiFetch('/api/support/reports', {
        method: 'POST',
        body: JSON.stringify({
          type: 'soporte',
          category: 'Contacto directo',
          reporterName: name.trim(),
          reporterEmail: email.trim(),
          subject,
          message: message.trim(),
          section: 'contacto',
        }),
      });
      setSubmitted(true);
    } catch {
      setSubmitted(true);
    } finally {
      setSending(false);
    }
  };

  const c = publicContacts || {};
  const locationParts = [
    c.mainStudioAddress,
    c.city,
    c.departmentOrState,
    c.country,
    c.postalCode,
  ].filter(Boolean);
  const displayLocation =
    locationParts.length > 0
      ? locationParts.join(', ')
      : settings?.platformLocation || '';
  const displayCustomerEmail =
    c.customerServiceEmail || settings?.platformContactEmail || '';
  const displaySupportEmail = c.technicalSupportEmail || '';
  const displayPhone = c.phone || settings?.platformPhone || '';
  const displayWhatsapp = c.whatsapp || '';
  const displayProdLine = c.productionLine || '';
  const displayStudioName = c.mainStudioName || c.commercialName || '';
  const displayHours = c.businessHours || '';
  const displayWebsite = c.websiteUrl || '';
  const displaySocials = Array.isArray(c.socialLinks) ? c.socialLinks : [];

  const hasAnyPublicChannel = Boolean(
    displayLocation ||
      displayCustomerEmail ||
      displaySupportEmail ||
      displayPhone ||
      displayWhatsapp ||
      displayProdLine ||
      displayStudioName ||
      displayHours ||
      displayWebsite ||
      displaySocials.length > 0
  );

  return (
    <section className="mx-auto max-w-7xl px-4 sm:px-6 py-12 sm:py-16">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-5 space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-medium text-[#60A5FA]">
              {c.commercialName || 'Contacto directo'}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-tight">
              Conecta con el equipo de Sound Lab Beats
            </h1>
            <p className="text-sm sm:text-base text-[#94A3B8] leading-relaxed">
              ¿Buscas una producción a medida, soporte sobre licencias musicales o alianzas para tu sello independiente? Escríbenos mediante el formulario y nuestro equipo atenderá tu solicitud.
            </p>
          </div>

          <div className="space-y-4 pt-4 border-t border-white/[0.08]">
            {!hasAnyPublicChannel ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#111118] p-4 text-xs text-[#94A3B8] leading-relaxed">
                Los canales públicos directos de Sound Lab Beats aparecerán aquí en cuanto el propietario publique los datos oficiales desde su panel administrativo. Mientras tanto, puedes escribirnos usando el formulario.
              </div>
            ) : (
              <>
                {(displayStudioName || displayLocation) && (
                  <div className="flex items-start gap-3">
                    <MapPin
                      className="h-5 w-5 text-[#8B5CF6] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-sm font-medium text-white">
                        {displayStudioName || 'Estudio Principal'}
                      </p>
                      {displayLocation && (
                        <p className="text-sm text-[#94A3B8]">{displayLocation}</p>
                      )}
                    </div>
                  </div>
                )}

                {displayCustomerEmail && (
                  <div className="flex items-start gap-3">
                    <Mail
                      className="h-5 w-5 text-[#60A5FA] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-sm font-medium text-white">Atención al cliente</p>
                      <a
                        href={`mailto:${displayCustomerEmail}`}
                        className="text-sm text-[#94A3B8] hover:text-white"
                      >
                        {displayCustomerEmail}
                      </a>
                    </div>
                  </div>
                )}

                {displaySupportEmail && (
                  <div className="flex items-start gap-3">
                    <Headphones
                      className="h-5 w-5 text-[#A78BFA] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-sm font-medium text-white">Soporte técnico</p>
                      <a
                        href={`mailto:${displaySupportEmail}`}
                        className="text-sm text-[#94A3B8] hover:text-white"
                      >
                        {displaySupportEmail}
                      </a>
                    </div>
                  </div>
                )}

                {displayPhone && (
                  <div className="flex items-start gap-3">
                    <Phone
                      className="h-5 w-5 text-[#8B5CF6] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-sm font-medium text-white">Teléfono oficial</p>
                      <p className="font-mono text-sm text-[#94A3B8] tabular-nums">
                        {displayPhone}
                      </p>
                    </div>
                  </div>
                )}

                {displayProdLine && (
                  <div className="flex items-start gap-3">
                    <Phone
                      className="h-5 w-5 text-[#60A5FA] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-sm font-medium text-white">Línea de producción</p>
                      <p className="font-mono text-sm text-[#94A3B8] tabular-nums">
                        {displayProdLine}
                      </p>
                    </div>
                  </div>
                )}

                {displayWhatsapp && (
                  <div className="flex items-start gap-3">
                    <MessageCircle
                      className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-sm font-medium text-white">WhatsApp oficial</p>
                      <a
                        href={`https://wa.me/${displayWhatsapp.replace(/[^\d]/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-sm text-emerald-300 hover:underline"
                      >
                        <span>{displayWhatsapp}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                )}

                {displayHours && (
                  <div className="flex items-start gap-3">
                    <Clock
                      className="h-5 w-5 text-[#94A3B8] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-sm font-medium text-white">Horario de atención</p>
                      <p className="text-sm text-[#94A3B8]">{displayHours}</p>
                    </div>
                  </div>
                )}

                {displayWebsite && (
                  <div className="flex items-start gap-3">
                    <Globe
                      className="h-5 w-5 text-[#60A5FA] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-sm font-medium text-white">Sitio web oficial</p>
                      <a
                        href={displayWebsite}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sm text-[#A78BFA] hover:underline"
                      >
                        <span>{displayWebsite}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                )}

                {displaySocials.length > 0 && (
                  <div className="pt-2 flex flex-wrap gap-2">
                    {displaySocials.map((soc) => (
                      <a
                        key={soc.id}
                        href={soc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#12121C] px-3 py-1.5 text-xs text-white hover:border-[#7C3AED]"
                      >
                        <span className="text-[#A78BFA]">{soc.platform}:</span>
                        <span>{soc.handle}</span>
                        <ExternalLink className="h-3 w-3 text-[#94A3B8]" />
                      </a>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#111118] p-6 sm:p-8">
          {submitted ? (
            <div className="py-12 text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#7C3AED]/20 border border-[#7C3AED]/40">
                <CheckCircle2 className="h-6 w-6 text-[#A78BFA]" />
              </div>
              <h2 className="font-display text-xl font-semibold text-white">
                Mensaje registrado
              </h2>
              <p className="text-sm text-[#94A3B8] max-w-md mx-auto">
                Gracias por comunicarte con Sound Lab Beats, {name}. Nuestro equipo revisará tu consulta.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSubmitted(false);
                  setMessage('');
                }}
                className="inline-flex h-10 items-center rounded-lg border border-white/10 bg-[#171722] px-4 text-sm font-medium text-white hover:border-[#7C3AED]/50 cursor-pointer"
              >
                Enviar otra consulta
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                    Nombre completo o artístico
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej. Mateo Castaño"
                    className="h-11 w-full rounded-lg border border-white/10 bg-[#09090D] px-3.5 text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                    Correo electrónico
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="mateo@correo.com"
                    className="h-11 w-full rounded-lg border border-white/10 bg-[#09090D] px-3.5 text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                  Motivo de contacto
                </label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="h-11 w-full rounded-lg border border-white/10 bg-[#09090D] px-3.5 text-sm text-white focus:border-[#7C3AED] focus:outline-none"
                >
                  <option>Cotización de producción personalizada</option>
                  <option>Soporte sobre licencias y derechos</option>
                  <option>Postulación como productor verificado</option>
                  <option>Alianzas con sellos o estudios</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                  Detalles del proyecto
                </label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Cuéntanos sobre el género, referencias sonoras o requerimientos..."
                  className="w-full rounded-lg border border-white/10 bg-[#09090D] p-3.5 text-sm text-white placeholder-[#64748B] focus:border-[#7C3AED] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#7C3AED] px-6 text-sm font-medium text-white hover:bg-[#6D28D9] transition-colors cursor-pointer"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>Enviar mensaje</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};
