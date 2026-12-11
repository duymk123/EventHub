"use client";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ticketApi } from "@/lib/api/endpoints";
import { MAX_SEATS_PER_ORDER, parseSeatId, seatId } from "@/lib/seats";
import type { Event } from "@/types";
import type { VenueLayoutDto, VenueSeatsDto } from "@/types/api";
import { VenueCanvas } from "../venue-canvas";
import { GaQuantityPopover } from "./ga-quantity-popover";
import { BookingCartBar } from "./booking-cart-bar";

export function VenueBooking({
  event,
  layout,
  selected,
  onChange,
  salesClosed,
}: {
  event: Event;
  layout: VenueLayoutDto;
  selected: string[];
  onChange: (next: string[]) => void;
  salesClosed: boolean;
}) {
  const [venueSeats, setVenueSeats] = useState<VenueSeatsDto | undefined>(undefined);
  const [gaPopover, setGaPopover] = useState<{ ticketTypeId: string; x: number; y: number } | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      ticketApi
        .getVenueSeats(event.id)
        .then((res) => {
          if (active) setVenueSeats(res);
        })
        .catch(() => {
          /* ignore transient poll error */
        });
    };
    load();
    const timer = window.setInterval(load, 4000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [event.id]);

  // Parse `selected` into assigned seat keys & GA quantities
  const { assignedSeatIdSet, assignedEntries, gaQuantities } = useMemo(() => {
    const idSet = new Set<string>();
    const entries: { ticketTypeId: string; seatLabel: string }[] = [];
    const ga: Record<string, number> = {};

    for (const token of selected) {
      const { tierId, code } = parseSeatId(token);
      if (code.startsWith("GA#")) {
        ga[tierId] = (ga[tierId] ?? 0) + 1;
      } else {
        entries.push({ ticketTypeId: tierId, seatLabel: code });
        const realUuid =
          venueSeats?.byTicketType[tierId]?.blocks &&
          Object.values(venueSeats.byTicketType[tierId].blocks)
            .map((b) => b[code]?.seatId)
            .find(Boolean);
        idSet.add(realUuid ?? token);
      }
    }
    return { assignedSeatIdSet: idSet, assignedEntries: entries, gaQuantities: ga };
  }, [selected, venueSeats]);

  function handleSeatClick(seat: { seatId: string; seatLabel: string; ticketTypeId: string; price: number }) {
    if (salesClosed) {
      toast.info("Sự kiện hiện đã đóng bán vé.");
      return;
    }
    const token = seatId(seat.ticketTypeId, seat.seatLabel);
    if (selected.includes(token)) {
      onChange(selected.filter((s) => s !== token));
      return;
    }
    if (selected.length >= MAX_SEATS_PER_ORDER) {
      toast.info(`Mỗi đơn chỉ chọn tối đa ${MAX_SEATS_PER_ORDER} vé.`);
      return;
    }
    onChange([...selected, token]);
  }

  function handleStandingChange(ticketTypeId: string, nextQty: number) {
    if (salesClosed) {
      toast.info("Sự kiện hiện đã đóng bán vé.");
      return;
    }
    const withoutThisGa = selected.filter((s) => {
      const p = parseSeatId(s);
      return !(p.tierId === ticketTypeId && p.code.startsWith("GA#"));
    });
    const allowed = Math.max(0, Math.min(nextQty, MAX_SEATS_PER_ORDER - withoutThisGa.length));
    const gaTokens = Array.from({ length: allowed }, (_, i) => seatId(ticketTypeId, `GA#${i + 1}`));
    onChange([...withoutThisGa, ...gaTokens]);
  }

  const activeGaType = gaPopover ? event.ticketTypes.find((t) => t.id === gaPopover.ticketTypeId) : undefined;
  const activeGaState = gaPopover ? venueSeats?.byTicketType[gaPopover.ticketTypeId] : undefined;
  const activeGaBlocksCount = gaPopover
    ? layout.layout.elements.filter((e) => e.type === "standing" && e.ticketTypeId === gaPopover.ticketTypeId).length
    : 0;

  return (
    <div className="venue-booking-wrap">
      <div className="h-[520px] w-full">
        <VenueCanvas
          canvasWidth={layout.canvasWidth}
          canvasHeight={layout.canvasHeight}
          elements={layout.layout.elements}
          ticketTypes={event.ticketTypes}
          venueSeats={venueSeats}
          mode="customer"
          selectedSeatIds={assignedSeatIdSet}
          gaQuantities={gaQuantities}
          onSeatClick={handleSeatClick}
          onStandingClick={(ticketTypeId, x, y) => {
            if (salesClosed) {
              toast.info("Sự kiện hiện đã đóng bán vé.");
              return;
            }
            setGaPopover({ ticketTypeId, x, y });
          }}
        />
      </div>

      <BookingCartBar
        ticketTypes={event.ticketTypes}
        selectedSeats={assignedEntries}
        gaQuantities={gaQuantities}
      />

      {gaPopover && activeGaType && (
        <GaQuantityPopover
          ticketType={activeGaType}
          available={activeGaState?.availableCount ?? activeGaType.available}
          totalQuota={activeGaState?.totalQuota ?? activeGaType.quota}
          blockCount={activeGaBlocksCount}
          quantity={gaQuantities[activeGaType.id] ?? 0}
          maxAddable={Math.max(0, MAX_SEATS_PER_ORDER - selected.length)}
          position={{ x: gaPopover.x, y: gaPopover.y }}
          onChange={(q) => handleStandingChange(activeGaType.id, q)}
          onClose={() => setGaPopover(null)}
        />
      )}
    </div>
  );
}
