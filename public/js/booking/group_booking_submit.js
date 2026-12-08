$(document).ready(function () {
  const form = $('#groupBookingForm');

  form.off('submit').on('submit', function (event) {
    event.preventDefault();

    if (typeof window.syncGroupBookingRoomSelection === 'function') {
      window.syncGroupBookingRoomSelection();
    }

    const checkedIds = [];
    $('#groupRoomsList .group-manual-checkbox:checked').each(function() {
      const id = $(this).attr('data-room-id');
      if (id) checkedIds.push(String(id));
    });
    if (checkedIds.length > 0) {
      $('#groupSelectedRooms').val(checkedIds.join(','));
      if (typeof window.syncGroupBookingRoomSelection === 'function') {
        window.syncGroupBookingRoomSelection();
      }
    }

    const selectedRooms = $('#groupSelectedRooms').val();
    const selectedRoomPrice = $('#groupSelectedRoomPrices').val();
    const qty = $('#groupNights').val();
    const daterange = $('#groupDaterange').val();
    const groupName = $('#groupName').val();
    const groupContact = window.ContactChannel
      ? window.ContactChannel.getValue('#groupContactChannel', '#groupContact')
      : $('#groupContact').val();
    const selectedRoomsArray = (selectedRooms || '').split(',').filter(Boolean);
    const selectedRoomsCount = selectedRoomsArray.length;
    const selectedRoomPriceArray = (selectedRoomPrice || '').split('|').filter(Boolean);
    const checkedDomCount = $('#groupRoomsList .group-manual-checkbox:checked').length;

    if (checkedDomCount > 0 && checkedDomCount !== selectedRoomsCount) {
      if (typeof window.syncGroupBookingRoomSelection === 'function') {
        window.syncGroupBookingRoomSelection();
      }
    }

    const finalSelectedRooms = ($('#groupSelectedRooms').val() || '').split(',').filter(Boolean);
    const finalSelectedPrices = ($('#groupSelectedRoomPrices').val() || '').split('|').filter(Boolean);
    const finalRoomsCount = finalSelectedRooms.length;

    if (finalSelectedPrices.length !== finalRoomsCount) {
      Swal.fire({
        icon: 'error',
        title: 'Room Pricing Mismatch',
        text: 'Each selected room must have a price. Please review your room selection and manual rates.',
      });
      return;
    }

    // Manual Price: every room needs its price typed (they start at 0)
    if ($('#groupBookingRoute').val() === 'manual_rate' && finalSelectedPrices.some((p) => !(parseFloat(p) > 0))) {
      Swal.fire({
        icon: 'warning',
        title: 'Enter the room prices',
        text: 'Manual Price: type the price a night of every room before saving.',
      });
      return;
    }

    const bed1Needed = parseInt($('#groupBed1Count').val(), 10) || 0;
    const bed2Needed = parseInt($('#groupBed2Count').val(), 10) || 0;
    const expectedRooms = bed1Needed + bed2Needed;
    if (expectedRooms > 0 && finalRoomsCount !== expectedRooms) {
      Swal.fire({
        icon: 'error',
        title: 'Incomplete Room Selection',
        text: `You selected ${finalRoomsCount} room(s) but requested ${expectedRooms}. Please check all required rooms before saving.`,
      });
      return;
    }

    const numberOfRooms = String(finalRoomsCount);
    const paymentStatus = $('#groupPaymentStatus').val();
    const bookingRoute = $('#groupBookingRoute').val();
    const guestType = $('#groupGuestType').val();
    const guestLevel = $('#groupGuestLevel').val();
    const checkOutStatus = $('#groupCheckOutStatus').val();
    const checkInStatus = $('#groupCheckInStatus').val();
    const holdPending = $('#groupHoldPendingCheckbox').is(':checked') ? 'true' : 'false';
    const remarks = $('#groupRemarks').val();
    const lateCheckoutFee = parseFloat($('#groupLateCheckoutFee').val()) || 0;

    const breakfastAdultQty = $('#groupBreakfastAdultQty').val();
    const breakfastAdultPrice = $('#groupBreakfastAdultPrice').val();
    const breakfastAdultId = $('#groupBreakfastAdultId').val();
    const breakfastKidQty = $('#groupBreakfastKidQty').val();
    const breakfastKidPrice = $('#groupBreakfastKidPrice').val();
    const breakfastKidId = $('#groupBreakfastKidId').val();
    const breakfastIndividual = $('#groupBreakfastIndividual').is(':checked');
    const extraBf = typeof window.getGroupExtraBreakfast === 'function' ? window.getGroupExtraBreakfast() : null;
    // extra bed: the beds of each selected room (same order as the rooms) and the price of one bed
    const extraBed = ($('#groupIncludeExtraBed').is(':checked') && typeof window.getGroupExtraBed === 'function') ? window.getGroupExtraBed() : null;
    
    const pickupServiceId = $('#groupPickupServiceId').val();
    const pickupPrice = $('#groupPickupPrice').val();

    const dropoffServiceId = $('#groupDropoffServiceId').val();
    const dropoffPrice = $('#groupDropoffPrice').val();

    const includePickup = $('#groupIncludePickup').is(':checked');
    const includeDropoff = $('#groupIncludeDropoff').is(':checked');
    const flightNumber = $('#groupFlightNumber').val();
    const dropoffFlightNumber = $('#groupDropoffFlightNumber').val();
    const passengerCount = $('#groupPassengerCount').val();

    if (!daterange || !groupName) {
      Swal.fire({
        icon: 'error',
        title: 'Incomplete Form',
        text: 'Please fill out all required fields before saving.',
      });
      return;
    }

    if (!selectedRooms || !finalRoomsCount) {
      Swal.fire({
        icon: 'warning',
        title: 'No Rooms Selected',
        text: 'Please select all required rooms for this group booking.',
      });
      return;
    }

    if (!qty || parseInt(qty, 10) <= 0) {
      Swal.fire({
        icon: 'warning',
        title: 'Invalid Stay Duration',
        text: 'Please select a valid check-in and check-out date range.',
      });
      return;
    }

    // a ticked breakfast box with no persons would be saved without breakfast
    if ($('#groupIncludeBreakfast').is(':checked')
        && !((parseInt(breakfastAdultQty, 10) || 0) + (parseInt(breakfastKidQty, 10) || 0))) {
      Swal.fire({
        icon: 'warning',
        title: 'Breakfast Persons Required',
        text: 'Enter the number of persons per room for breakfast, or untick Add Breakfast.',
      });
      return;
    }

    const state = typeof window.getGroupBookingState === 'function'
      ? window.getGroupBookingState()
      : { discount: 0 };

    const discount = parseFloat(state.discount) || 0;
    const discountRemarks = state.discountRemarks || '';
    const paidAmount = parseFloat(String($('#groupPaidAmount').val() || '0').replace(/,/g, '')) || 0; // the box shows 11,700.00
    // Paid Amount above the total: the box keeps what was typed (a red line says so), and the booking is not saved that way
    if ($('#groupPaidOverNote').is(':visible')) {
      Swal.fire({ icon: 'warning', title: 'Paid Amount too high', text: $('#groupPaidOverNote').text() });
      $('#groupPaidAmount').trigger('focus');
      return;
    }

    // Get individual billing flag (inverted logic - checked = individual, unchecked = consolidated)
    const individualBilling = $('#groupIndividualBilling').is(':checked');
    const consolidatedBilling = !individualBilling; // Inverted logic
    console.log('🔄 Frontend - Individual Billing Checkbox:', individualBilling ? 'CHECKED (Individual)' : 'UNCHECKED (Master/Consolidated)');

    // Get agency ID if booking route is agency
    const agencyId = bookingRoute === 'agency' ? $('#groupAgencySelect').val() || null : null;
    const agencyPayer = bookingRoute === 'agency'
      ? ($('input[name="groupAgencyPayer"]:checked').val() || 'agency')
      : null;
    if (typeof window.syncGroupChannelBookingId === 'function') {
      window.syncGroupChannelBookingId();
    }

    const channelBookingId = (
      ($('#groupChannelBookingId').val() || '').trim()
      || ($('#groupChannelBookingIdHidden').val() || '').trim()
      || ($('#modal-add-group-booking #groupChannelBookingId').val() || '').trim()
    );

    // Validate agency selection if booking route is agency
    if (bookingRoute === 'agency' && (!agencyId || agencyId.trim() === '')) {
      Swal.fire({
        icon: 'error',
        title: 'Agency Required',
        text: 'Please select an agency for agency bookings.',
      });
      // Highlight the agency select field
      const agencyWrapper = $('#groupAgencySelectWrapper, #editGroupAgencySelectWrapper');
      if (agencyWrapper.length) {
        agencyWrapper.css('border', '2px solid #e53935');
        agencyWrapper.css('border-radius', '4px');
        setTimeout(() => {
          agencyWrapper.css('border', '');
        }, 3000);
      }
      return;
    }

    if ((includePickup || includeDropoff) && !passengerCount) {   // flight numbers are optional
      Swal.fire({
        icon: 'error',
        title: 'Flight Info Required',
        text: 'Please enter the Number of Passengers for Pick-up/Drop-off.',
      });
      return;
    }

    // Senior/PWD Discount used to populate this (per-room, for Individual
    // Billing) - removed as redundant with Additional Discount. Sent empty;
    // the backend already treats a missing/short entry as 0 per room.
    const perRoomDiscounts = [];

    // Check if joining existing group
    const existingGroupId = $('#groupBookingId').val();
    const isJoiningGroup = $('#groupJoinExistingGroup').val() === 'true' && existingGroupId;
    
    const ajaxData = {
      paymentMethod: $('#groupPaymentMethod').val() || 'cash',   // how the money paid now came in
      selectedRooms: $('#groupSelectedRooms').val(),
      selectedRoomPrice: $('#groupSelectedRoomPrices').val(),
      // each room's nights (same order as selectedRooms) when the rooms check out on different days; '' = the whole range
      roomNights: typeof window.getGroupRoomNightsList === 'function' ? window.getGroupRoomNightsList() : '',
      qty,
      daterange,
      groupName,
      groupContact,
      numberOfRooms,
      paymentStatus,
      bookingRoute,
      guestType,
      guestLevel,
      checkInStatus,
      checkOutStatus,
      holdPending,
      remarks,
      agencyId,
      agencyPayer,
      channelBookingId,
      breakfastAdultQty,
      breakfastAdultPrice,
      breakfastAdultId,
      breakfastKidQty,
      breakfastKidPrice,
      breakfastKidId,
      breakfastIndividual: breakfastIndividual ? 'on' : '',
      // Extra breakfast (beyond the 2 per room already in the rate tier), per room in the
      // same order as selectedRooms; charged once per booking.
      breakfastExtraPerRoom: JSON.stringify(extraBf ? extraBf.perRoom : []),
      breakfastExtraAdultPrice: extraBf ? extraBf.adultPrice : 0,
      extraBedPerRoom: JSON.stringify(extraBed ? extraBed.perRoom : []),
      extraBedPrice: extraBed ? extraBed.price : 0,
      breakfastExtraKidPrice: extraBf ? extraBf.kidPrice : 0,
      pickupServiceId,
      pickupPrice,
      dropoffServiceId,
      dropoffPrice,
      flightNumber,
      dropoffFlightNumber,
      passengerCount,
      paidAmount,
      discount,
      discountRemarks,
      individualBilling: individualBilling ? 'on' : '', // Inverted logic
      perRoomDiscounts,
      lateCheckoutFee,
      isContractedRate: $('#groupIncludeContractedRate').is(':checked') ? 1 : 0,
      existingGroupId: isJoiningGroup ? existingGroupId : null // Include existing group ID if joining
    };

    console.log('🔄 Frontend - Sending AJAX Data:', {
      consolidatedBilling: consolidatedBilling,
      consolidatedBillingType: typeof consolidatedBilling,
      consolidatedBillingValue: consolidatedBilling
    });

    $.ajax({
      url: '/booking/add_group_booking',
      type: 'POST',
      data: ajaxData,
      success: function (response) {
        // Lets any page listen for a completed booking without this script
        // needing to know about them - e.g. Room Checker resets its Rate
        // Summary panel back to a blank slate once a booking actually saves.
        document.dispatchEvent(new CustomEvent('bookingSaved', { detail: { bookingId: response.bookingId } }));

        window.__groupBookingSavedFromCalendar = true;
        if (typeof window.resetCalendarGroupSelection === 'function') {
          window.resetCalendarGroupSelection();
        }

        const modalEl = document.getElementById('modal-add-group-booking');
        if (modalEl && typeof bootstrap !== 'undefined' && bootstrap.Modal) {
          const modalInstance = bootstrap.Modal.getInstance(modalEl);
          if (modalInstance) {
            modalInstance.hide();
          } else {
            $('#modal-add-group-booking').modal('hide');
          }
        } else {
          $('#modal-add-group-booking').modal('hide');
        }

        if (typeof window.refreshCalendarAfterBookingSave === 'function') {
          window.refreshCalendarAfterBookingSave();
        }
        
        // Prepare voucher data for auto-download
        const daterange = $('#groupDaterange').val() || '';
        const dateFrom = daterange.includes(' to ') ? daterange.split(' to ')[0] : '';
        const dateTo = daterange.includes(' to ') ? daterange.split(' to ')[1].split('(')[0].trim() : '';
        // Room numbers change too often to print reliably - show a count on the voucher, not the numbers
        const selectedRoomNumbers = ($('#groupSelectedRoomNumbers').val()||'').split(',').filter(Boolean);
        const roomNumbersForVoucher = selectedRoomNumbers.length > 0
          ? `${selectedRoomNumbers.length} Room${selectedRoomNumbers.length === 1 ? '' : 's'}`
          : 'No rooms selected';

        const totalText = $('#groupComputedTotal').text() || '0';
        const numericTotal = totalText.replace(/[^0-9.]/g, '').split(' ')[0] || '0';
        
        const paidText = $('#groupComputedPaidAmount').text() || '0';
        const numericPaid = paidText.replace(/[^0-9.]/g, '').split(' ')[0] || '0';
        
        const balanceText = $('#groupComputedBalance').text() || '0';
        const numericBalance = balanceText.replace(/[^0-9.]/g, '').split(' ')[0] || '0';

        // Calculate room charges
        const nights = parseInt($('#groupNights').val(), 10) || 0;
        const pricesRaw = $('#groupSelectedRoomPrices').val();
        const prices = pricesRaw ? pricesRaw.split('|').map(p => parseFloat(p) || 0) : [];
        const baseSubtotal = prices.reduce((sum, price) => sum + price, 0);
        // each room's price x its own nights (rooms of a calendar group can check out on different days)
        const roomLines = window.getGroupVoucherRoomLines ? window.getGroupVoucherRoomLines() : '';
        const roomCharges = roomLines ? JSON.parse(roomLines).reduce((sum, l) => sum + l.r * l.n, 0) : baseSubtotal * nights;
        
        // Calculate services total (exclude late checkout fee)
        const adultQty = $('#groupIncludeBreakfast').is(':checked') ? (parseInt($('#groupBreakfastAdultQty').val(), 10) || 0) : 0;
        const adultPrice = parseFloat($('#groupBreakfastAdultPrice').val()) || 0;
        const kidQty = $('#groupIncludeBreakfast').is(':checked') ? (parseInt($('#groupBreakfastKidQty').val(), 10) || 0) : 0;
        const kidPrice = parseFloat($('#groupBreakfastKidPrice').val()) || 0;
        const breakfastIndividual = $('#groupBreakfastIndividual').is(':checked');
        const selectedRooms = $('#groupSelectedRooms').val();
        const numRooms = selectedRooms ? selectedRooms.split(',').length : 1;
        const breakfastTotalWithIndividual = extraBf ? extraBf.total : 0;
        const pickupPrice = $('#groupIncludePickup').is(':checked') ? parseFloat($('#groupPickupPrice').val()) || 0 : 0;
        const dropoffPrice = $('#groupIncludeDropoff').is(':checked') ? parseFloat($('#groupDropoffPrice').val()) || 0 : 0;
        // Exclude late checkout fee from servicesTotal as it's displayed separately
        const extraBedTotalNow = extraBed ? extraBed.total : 0;
        const servicesTotal = breakfastTotalWithIndividual + pickupPrice + dropoffPrice + extraBedTotalNow;

        // Use confirmation number from response as voucher number
        // If no confirmation number in response, fallback to auto-generated
        let vno = response.confirmationNumber;
        if (!vno) {
          const now = new Date();
          const yyyy = now.getFullYear();
          const mm = String(now.getMonth() + 1).padStart(2, '0');
          const dd = String(now.getDate()).padStart(2, '0');
          const hours = String(now.getHours()).padStart(2, '0');
          const minutes = String(now.getMinutes()).padStart(2, '0');
          vno = `GV${yyyy}${mm}${dd}${hours}${minutes}`;
        }

        const bookingData = {
          voucherNo: vno,
          groupName: $('#groupName').val() || 'Group Booking',
          groupContact: (window.ContactChannel
            ? window.ContactChannel.getValue('#groupContactChannel', '#groupContact')
            : $('#groupContact').val()) || '',
          dateFrom: dateFrom,
          dateTo: dateTo,
          roomSummary: roomNumbersForVoucher || 'No rooms selected',
          // people of ALL the rooms (the form asks per room): same meaning as the voucher of a saved group
          breakfastAdult: $('#groupIncludeBreakfast').is(':checked') ? adultQty * numRooms : 0,
          breakfastKid: $('#groupIncludeBreakfast').is(':checked') ? kidQty * numRooms : 0,
          breakfastAdultPrice: adultPrice,
          breakfastKidPrice: kidPrice,
          pickup: pickupPrice,
          dropoff: dropoffPrice,
          breakfastExtraQty: extraBf ? extraBf.perRoom.reduce((n, r) => n + r.a + r.k, 0) : 0,
          breakfastExtraTotal: extraBf ? extraBf.total : 0,
          extraBedQty: extraBed ? extraBed.totalQty : 0,
          extraBedTotal: extraBed ? extraBed.total : 0,
          remarks: $('#groupRemarks').val() || '',
          total: numericTotal,
          paidAmount: numericPaid,
          balance: numericBalance,
          checkOutStatus: $('#groupCheckOutStatus').val() || 0,
          lateCheckoutFee: parseFloat($('#groupLateCheckoutFee').val()) || 0,
          discount: $('#groupIncludeDiscount').is(':checked') ? (parseFloat($('#groupDiscount').val()) || 0) : 0,
          reservationFee: 0,
          roomCharges: roomCharges.toFixed(2),
          roomLines: roomLines,
          servicesTotal: servicesTotal.toFixed(2)
        };

        // Create form to trigger voucher download
        const form = $('<form>', {
          method: 'POST',
          action: '/booking/generate-group-voucher?download=1',
          target: '_blank'
        });
        for (let key in bookingData) {
          form.append($('<input>', { type: 'hidden', name: key, value: bookingData[key] }));
        }
        $('body').append(form);
        form.submit();
        form.remove();

        const isConsolidated = consolidatedBilling;

        // Show the actual calculated amounts from backend response
        const grandTotal = parseFloat(response.grandTotal) || 0;
        const discount = parseFloat(response.discount) || 0;
        const paidAmount = parseFloat(response.paidAmount) || 0;

        // Calculate the breakdown consistently for both billing types
        // Backend formula: grandTotal = (roomCharges + services) - discount
        // So: subtotal = grandTotal + discount
        const subtotal = grandTotal + discount;

        const details = response && response.grandTotal !== undefined
          ? `Grand Total: ₱${grandTotal.toLocaleString()}\n\n` +
            `Breakdown:\n` +
            `• Discount: -₱${discount.toLocaleString()}\n` +
            `• Paid Amount: ₱${paidAmount.toLocaleString()}\n` +
            `• Balance: ₱${(grandTotal - paidAmount).toLocaleString()}\n\n` +
            `${isConsolidated ? '✅ Master Billing: All charges applied to main booking' : '✅ Individual Billing: Separate charges per room'}\n\n` +
            `✅ Voucher is downloading...`
          : `The group booking has been added successfully.\n\n${isConsolidated ? '✅ Master Billing: All charges applied to main booking' : '✅ Individual Billing: Separate charges per room'}\n\n` +
            `✅ Voucher is downloading...`;

        console.log('🔄 Success Message - Debug Values:', {
          rawResponse: response,
          grandTotal: grandTotal,
          discount: discount,
          paidAmount: paidAmount,
          isConsolidated: isConsolidated,
          calculatedSubtotal: subtotal
        });

        Swal.fire({
          title: 'Group Booking Successful!',
          text: details,
          icon: 'success',
          confirmButtonText: 'OK',
          timer: 2500,
          timerProgressBar: true
        });
      },
      error: function (xhr) {
        Swal.fire({
          title: 'Error',
          text: xhr?.responseJSON?.message || 'An error occurred while saving the group booking. Please try again.',
          icon: 'error',
          confirmButtonText: 'OK'
        });
      }
    });
  });
});


