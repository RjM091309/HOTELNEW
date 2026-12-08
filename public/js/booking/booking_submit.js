function postSetMaintenance(bookingId, reason, guestName) {
  return new Promise((resolve, reject) => {
    $.post('/booking/set-maintenance', { bookingId, reason, guestName: guestName || '' })
      .done(resolve)
      .fail((xhr) => reject(new Error(xhr?.responseJSON?.message || 'Failed to set Maintenance.')));
  });
}

function postReopenMaintenance(bookingId) {
  return new Promise((resolve, reject) => {
    $.post('/booking/reopen-maintenance', { bookingId })
      .done(resolve)
      .fail((xhr) => reject(new Error(xhr?.responseJSON?.message || 'Failed to reopen booking.')));
  });
}

window.postSetMaintenance = postSetMaintenance;
window.postReopenMaintenance = postReopenMaintenance;

function getSelectValueOrFirst($select, fallback) {
  const val = $select.val();
  if (val) return val;
  const first = $select.find('option:not([disabled])').first().val();
  return first || fallback;
}

function parseAddBookingDateRange(daterange) {
  if (!daterange || !daterange.includes(' to ')) {
    return { checkIn: '-', checkOut: '-' };
  }
  const parts = daterange.split(' to ');
  const checkIn = parts[0].trim();
  const checkOut = (parts[1] || '').split('(')[0].trim();
  return { checkIn: checkIn || '-', checkOut: checkOut || '-' };
}

// a saved booking shows in the booking list it was added from
$(document).off('ajaxSuccess.addBookingList').on('ajaxSuccess.addBookingList', function (event, xhr, settings) {
  if (!settings || settings.url !== '/booking/add_booking') return;
  if (!xhr.responseJSON || xhr.responseJSON.success === false) return;
  ['#booking_tbl', '#agency_booking_tbl'].forEach(function (selector) {
    if ($.fn.DataTable && $.fn.DataTable.isDataTable(selector)) $(selector).DataTable().ajax.reload(null, false);
  });
});

$(document).ready(function () {
    // This saves the Add Booking form (views/partials/navbar.ejs no longer binds its own save over it once this is set);
    // a Direct Reservation (no room) goes to the navbar's save, the one that knows that flow.
    window.bookingSubmitBound = true;
    $('#addbooking').off('submit').on('submit', function (e) {
      // Manual Price: a price per night has to be typed in (it starts at 0)
      if ($('#bookingRoute').val() === 'manual_rate' && !$('#groupBookingCheckbox').is(':checked')
          && !(parseFloat(String($('#price').val() || '').replace(/,/g, '')) > 0)) {
        e.preventDefault();
        Swal.fire({ icon: 'warning', title: 'Rate / Per Night required', text: 'Manual Price is selected: type the price per night.' })
          .then(() => $('#price').trigger('focus'));
        return false;
      }
      if ($('#directReservationFlag').val() === 'true' && typeof window.navbarAddBookingSubmit === 'function') {
        return window.navbarAddBookingSubmit.call(this, e);
      }
      e.preventDefault();

      // Show confirmation dialog before proceeding
      Swal.fire({
        title: 'Confirm Booking',
        text: 'Are you sure you want to save this booking?',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Yes, Save Booking',
        cancelButtonText: 'Cancel',
        confirmButtonColor: '#6f9c40',
        cancelButtonColor: '#dc3545'
      }).then((result) => {
        // If user clicks cancel, don't proceed
        if (!result.isConfirmed) {
          return;
        }
        
        // Proceed with the booking
        processBooking();
      });
    });
    
    // Block a booking whose 12-noon check-out day already has an Early Check-In
    // in the same room (that guest can be in from ~1 AM -> overlap).
    async function earlyCheckInConflictBlocks(roomId, daterange) {
      try {
        if (!roomId || !daterange || !daterange.includes(' to ')) return false;
        const endRaw = daterange.split(' to ')[1].split('(')[0].trim();
        const coDate = new Date(endRaw);
        if (isNaN(coDate)) return false;
        // local YYYY-MM-DD (avoid UTC shift in Manila / UTC+8)
        const localKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const coKey = localKey(coDate);
        const dateKeyOf = raw => {
          if (typeof raw === 'string') {
            const m = raw.match(/^(\d{4}-\d{2}-\d{2})/);
            if (m) return m[1];
          }
          const dd = new Date(raw);
          return isNaN(dd) ? null : localKey(dd);
        };
        const cancelled = ['cancelled', 'canceled', 'void', 'no-show', 'no show', 'noshow'];

        const res = await fetch('/calendar/bookings', { headers: { 'Accept': 'application/json' } });
        const list = await res.json();
        const hit = (Array.isArray(list) ? list : []).find(b => {
          if (String(b.ROOM_ID) !== String(roomId)) return false;
          const status = String(b.BOOKING_STATUS || '').toLowerCase();
          if (cancelled.includes(status)) return false;
          const ci = b.CHECK_IN_STATUS ?? b.checkInStatus ?? b.check_in_status;
          if (Number(ci) !== 2) return false;
          const inRaw = b.CHECK_IN_DATE ?? b.check_in_date ?? b.checkInDate;
          return dateKeyOf(inRaw) === coKey;
        });
        if (!hit) return false;

        Swal.fire({
          icon: 'error',
          title: 'Not Allowed - Early Check-In Conflict',
          html: `This room has an <strong>Early Check-In</strong> on <strong>${endRaw}</strong>. ` +
                `A booking that only checks out at 12 noon that day would overlap it. ` +
                `Pick another room or change the dates.`,
          confirmButtonText: 'OK'
        });
        return true;
      } catch (e) {
        return false; // never block on a fetch error - the server check still guards
      }
    }

    // Function to handle the actual booking processing
    async function processBooking() {
      // SINGLE BOOKING LOGIC ONLY
      const roomId = $('#addroom').val();
      const daterange = $('#daterange').val();

      if (await earlyCheckInConflictBlocks(roomId, daterange)) return;
      const fullname = $('#txtFullNameAdd').val();
      const number = window.ContactChannel
        ? window.ContactChannel.getValue('#contactChannel', '#txtNumber')
        : $('#txtNumber').val();
      const address = $('#txtAddress').val();
      const guestsCount = $('#maxOccupants').val();
      const paidAmount = String($('#paidAmount').val() || '0').replace(/,/g, ''); // the box shows 7,100.00
      const paymentStatus = $('#paymentStatus').val();
      const paymentMethod = $('#paymentMethod').val() || 'cash';
      const roomPrice = $('#baseprice').val();
      const qty = $('#diffindays').val();
      // the price of each night (weekday / weekend), kept with the bill
      const rateNow = typeof getRoomRateDetails === 'function' ? getRoomRateDetails() : null;
      const nightRates = rateNow && rateNow.nightPrices && rateNow.nightPrices.length ? JSON.stringify(rateNow.nightPrices) : '';
      const nationality = ($('#nationality').val() || '').trim();
      const txtGuestID = $('#guestID').val();
      const bookingRoute = $('#bookingRoute').val();
      const checkInStatus = $('#checkInStatus').val();
      const checkOutStatus = $('#checkOutStatus').val();
      const holdPending = $('#holdPendingCheckbox').is(':checked') ? 'true' : 'false';
      const bookingRemarks = $('#bookingRemarks').val();
      const agencyID = $('#agencySelect').val();
      const agencyPayer = bookingRoute === 'agency'
        ? ($('input[name="agencyPayer"]:checked').val() || 'agency')
        : null;
      const channelBookingId = ($('#channelBookingId').val() || '').trim();
      const voucherNo = $('#voucherNo').val();
      // Services/Transport
      const breakfastAdultQty = $('#breakfastAdultQty').val();
      const breakfastAdultPrice = $('#breakfastAdultPrice').val();
      const breakfastAdultId = $('#breakfastAdultId').val();
      const breakfastKidQty = $('#breakfastKidQty').val();
      const breakfastKidPrice = $('#breakfastKidPrice').val();
      const breakfastKidId = $('#breakfastKidId').val();
      const pickupServiceId = $('#pickupServiceId').val();
      const pickupPrice = $('#pickupPrice').val();
      const dropoffServiceId = $('#dropoffServiceId').val();
      const dropoffPrice = $('#dropoffPrice').val();
      const includePickup = $('#includePickup').is(':checked');
      const includeDropoff = $('#includeDropoff').is(':checked');
      const flightNumber = $('#flightNumber').val();
      const dropoffFlightNumber = $('#dropoffFlightNumber').val();
      const pickupDate = $('#pickupDate').val();
      const passengerCount = $('#passengerCount').val();
      // Extra bed (beds x price of one bed): only when the option is ticked
      const extraBedOn = $('#includeExtraBed').is(':checked');
      const extraBedQty = extraBedOn ? (parseInt($('#extraBedQty').val(), 10) || 0) : 0;
      const extraBedPrice = extraBedOn ? (parseFloat($('#extraBedPrice').val()) || 0) : 0;
      // Extra breakfast: the people above the 2 that the rate includes, and the price of one
      const extraBf = typeof getSingleExtraBreakfast === 'function' ? getSingleExtraBreakfast() : {};
      const extraBfAdultQty = extraBf.adultQty || 0;
      const extraBfAdultPrice = extraBf.adultPrice || 0;
      const extraBfKidQty = extraBf.kidQty || 0;
      const extraBfKidPrice = extraBf.kidPrice || 0;

      // Discount and fees
      const seniorPwdDiscount = $('#includeSeniorPwdDiscount').is(':checked') ? parseFloat($('#seniorPwdDiscount').val()) || 0 : 0;
      const seniorPwdDiscountPercent = $('#includeSeniorPwdDiscount').is(':checked') ? parseFloat($('#seniorPwdDiscountPercent').val()) || 20 : 0;
      const discountAmount = $('#includeDiscount').is(':checked') ? $('#discountAmount').val() : 0;
      const discountRemarks = $('#includeDiscount').is(':checked') ? ($('#discountRemarks').val() || '') : '';
      const reservationFeeAmount = $('#includeReservationFee').is(':checked') ? $('#reservationFeeAmount').val() : 0;
      const lateCheckoutFee = $('#lateCheckoutFee').val();
      const isLongTermStay = $('#includeLongTermStay').is(':checked') ? 1 : 0;
      const roomChangeNote = isLongTermStay ? $('#roomChangeNote').val() : '';
      const isContractedRate = $('#includeContractedRate').is(':checked') ? 1 : 0;
      console.log('DEBUG Single Booking: lateCheckoutFee =', lateCheckoutFee, 'checkInStatus =', $('#checkInStatus').val());

      // Validate agency selection if booking route is agency
      if (bookingRoute === 'agency' && (!agencyID || agencyID.trim() === '')) {
        Swal.fire({
          icon: 'error',
          title: 'Agency Required',
          text: 'Please select an agency for agency bookings.',
        });
        // Highlight the agency select field
        $('#agencySelectWrapper').css('border', '2px solid #e53935');
        $('#agencySelectWrapper').css('border-radius', '4px');
        setTimeout(() => {
          $('#agencySelectWrapper').css('border', '');
        }, 3000);
        return;
      }
      
      if (!roomId || !daterange || !fullname || !guestsCount || !paymentStatus || !roomPrice) {
        Swal.fire({
          icon: 'error',
          title: 'Oops...',
          text: 'Please fill all the required fields for booking!',
        });
        return;
      }

      // a ticked breakfast box with no persons would be saved without breakfast
      if ($('#includeBreakfast').is(':checked')
          && !((parseInt(breakfastAdultQty, 10) || 0) + (parseInt(breakfastKidQty, 10) || 0))) {
        Swal.fire({
          icon: 'warning',
          title: 'Breakfast Persons Required',
          text: 'Enter the number of persons for breakfast, or untick Breakfast.',
        });
        return;
      }

      if ((includePickup || includeDropoff) && !passengerCount) {
        Swal.fire({
          icon: 'error',
          title: 'Flight Info Required',
          text: 'Please enter the Number of Passengers for Pick-up/Drop-off.',
        });
        return;
      }

      $.ajax({
        url: '/booking/add_booking',
        type: 'POST',
        data: {
          room_id: roomId, fullname, number, address, daterange, maxOccupants: guestsCount,
          paidAmount, paymentMethod, paymentStatus, price: roomPrice, diffindays: qty, nationality, guestID: txtGuestID,
          bookingRoute, checkInStatus, checkOutStatus, holdPending, bookingRemarks, agencyID, agencyPayer, channelBookingId, voucherNo,
          breakfastAdultQty, breakfastAdultPrice, breakfastAdultId,
          breakfastKidQty, breakfastKidPrice, breakfastKidId,
          pickupServiceId, pickupPrice, dropoffServiceId, dropoffPrice,
          flightNumber, dropoffFlightNumber, pickupDate, passengerCount,
          extraBedQty, extraBedPrice, extraBfAdultQty, extraBfAdultPrice, extraBfKidQty, extraBfKidPrice,
          discount: discountAmount, discountRemarks, seniorPwdDiscount, seniorPwdDiscountPercent, reservationFee: reservationFeeAmount, lateCheckoutFee,
          isLongTermStay, roomChangeNote, isContractedRate, nightRates
        },
        success: function (response) {
            console.log('Booking response:', response);
            $('#modal-addbooking').modal('hide');

            // Lets any page listen for a completed booking without this script
            // needing to know about them - e.g. Room Checker resets its Rate
            // Summary panel back to a blank slate once a booking actually saves.
            if (response.success) {
              document.dispatchEvent(new CustomEvent('bookingSaved', { detail: { bookingId: response.bookingId } }));
            }

            const isUnassignedRoom = !roomId || roomId === '' || roomId === '0' || roomId === 0;
            const onDashboard = window.location.pathname.includes('/dashboard');
            if (!isUnassignedRoom && !onDashboard) {
              if (typeof window.refreshCalendarAfterBookingSave === 'function') {
                window.refreshCalendarAfterBookingSave();
              }
            }
            
            if (response.success && response.bookingId) {
              const bookingId = response.bookingId;
              const confirmationNumber = response.confirmationNumber;
              console.log('Triggering voucher download for bookingId:', bookingId, 'confirmationNumber:', confirmationNumber);
              
              try {
                const form = document.createElement('form');
                form.method = 'POST';
                form.action = '/booking/generate-voucher?download=1';
                form.target = '_blank';
                form.style.display = 'none';
                
                const bookingIdInput = document.createElement('input');
                bookingIdInput.type = 'hidden';
                bookingIdInput.name = 'bookingId';
                bookingIdInput.value = bookingId;
                form.appendChild(bookingIdInput);
                
                document.body.appendChild(form);
                form.submit();
                
                setTimeout(() => {
                  if (form.parentNode) {
                    form.remove();
                  }
                }, 2000);
              } catch (error) {
                console.error('Error in voucher download:', error);
              }
            } else if (!response.success || !response.bookingId) {
              console.error('Booking response missing success or bookingId:', response);
            }
            
            if (response.success && response.bookingId) {
              const checkInDateStr = daterange.split(' to ')[0].trim();
              const today = new Date();
              today.setHours(0, 0, 0, 0);
              
              let checkInDate;
              if (typeof moment !== 'undefined') {
                checkInDate = moment(checkInDateStr, 'MMM DD, YYYY').toDate();
              } else {
                const months = {
                  'Jan': 0, 'Feb': 1, 'Mar': 2, 'Apr': 3, 'May': 4, 'Jun': 5,
                  'Jul': 6, 'Aug': 7, 'Sep': 8, 'Oct': 9, 'Nov': 10, 'Dec': 11
                };
                const parts = checkInDateStr.split(' ');
                if (parts.length === 3) {
                  const month = months[parts[0]];
                  const day = parseInt(parts[1].replace(',', ''));
                  const year = parseInt(parts[2]);
                  checkInDate = new Date(year, month, day);
                } else {
                  checkInDate = new Date(checkInDateStr);
                }
              }
              
              if (checkInDate && !isNaN(checkInDate.getTime())) {
                checkInDate.setHours(0, 0, 0, 0);
                
                if (checkInDate.getTime() === today.getTime()) {
                  const socketAvailable = typeof window.dashboardSocket !== 'undefined' && 
                                         window.dashboardSocket && 
                                         window.dashboardSocket.connected;
                  
                  if (!socketAvailable) {
                    fetch(`/booking/booking_details/${response.bookingId}`)
                      .then(res => res.json())
                      .then(bookingData => {
                        if (bookingData && bookingData.BookingID) {
                          if (typeof window.addBookingToCheckedInTab === 'function') {
                            window.addBookingToCheckedInTab(bookingData);
                          }
                        }
                      })
                      .catch(err => {
                        console.error('Error fetching booking details (fallback):', err);
                      });
                  }
                }
              }
            }
            
            setTimeout(function() {
              Swal.fire({
                title: 'Booking Successful!',
                text: 'Your booking has been added successfully. Voucher is downloading...',
                icon: 'success',
                confirmButtonText: 'OK',
                timer: 2500,
                timerProgressBar: true
              });
            }, 0);
          },
          error: function (err) {
            Swal.fire({
              title: 'Error!',
              text: err?.responseJSON?.message || 'An error occurred. Please try again later.',
              icon: 'error',
              confirmButtonText: 'OK'
            });
          }
        });
      }

    $('#btnAddBookingMaintenance').off('click').on('click', async function (e) {
      e.preventDefault();

      const roomId = $('#addroom').val();
      const daterange = $('#daterange').val();

      if (!roomId || !daterange) {
        Swal.fire({
          icon: 'error',
          title: 'Missing Info',
          text: 'Please select a room and date range first.',
        });
        return;
      }

      const confirmResult = await Swal.fire({
        title: 'Set Out of Order?',
        text: 'This will mark the room out of order for these dates, so it cannot be booked. No guest details are required.',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'OK',
        cancelButtonText: 'Cancel',
        confirmButtonColor: '#212529',
      });

      if (!confirmResult.isConfirmed) return;

      const roomNo = $('#addroom option:selected').text().trim() || '-';
      const { checkIn, checkOut } = parseAddBookingDateRange(daterange);
      const showPopup = window.showMaintenanceSchedulePopup;

      if (!showPopup) {
        Swal.fire('Error', 'Maintenance popup is not available. Please refresh the page.', 'error');
        return;
      }

      const reason = await showPopup({
        roomNo,
        checkIn,
        checkOut,
        parentModalEl: document.getElementById('modal-addbooking'),
      });

      if (reason === null) return;

      const roomPrice = $('#baseprice').val() || '0';
      const qty = $('#diffindays').val() || '1';
      const maxOccupants = $('#maxOccupants').val() || '1';

      $.ajax({
        url: '/booking/add_booking',
        type: 'POST',
        data: {
          room_id: roomId,
          fullname: 'Maintenance',
          number: '',
          daterange,
          maxOccupants,
          paidAmount: 0,
          paymentStatus: 'unpaid',
          price: roomPrice,
          diffindays: qty,
          bookingRoute: 'walk-in',
          checkInStatus: '1',
          checkOutStatus: '0',
          holdPending: 'false',
          bookingRemarks: reason,
          discount: 0,
          seniorPwdDiscount: 0,
          seniorPwdDiscountPercent: 0,
          lateCheckoutFee: 0,
          isLongTermStay: 0,
          roomChangeNote: '',
          isMaintenance: 1,
        },
        success: function (response) {
          if (!response.success || !response.bookingId) {
            Swal.fire('Error', response.message || 'Failed to create maintenance block.', 'error');
            return;
          }

          $('#modal-addbooking').modal('hide');

          if (typeof window.refreshCalendarAfterBookingSave === 'function') {
            window.refreshCalendarAfterBookingSave();
          } else if (typeof refreshCalendarBookings === 'function') {
            refreshCalendarBookings();
          }

          Swal.fire({
            icon: 'success',
            title: 'Maintenance',
            text: response.message || 'Room set to Maintenance.',
            timer: 2500,
            showConfirmButton: false,
            timerProgressBar: true,
          });
        },
        error: function (xhr) {
          const msg = xhr && xhr.responseJSON && xhr.responseJSON.message;
          Swal.fire('Error', msg ? 'The room could not be set to Out of order: ' + msg : 'An error occurred while setting maintenance.', 'error');
        },
      });
    });
  });

// Function to add booking to checked-in-content tab dynamically
// Make it globally available for socket events
window.addBookingToCheckedInTab = function(bookingData) {
  try {
    // Check if we're on the dashboard page
    const checkedInTab = document.querySelector('#checked-in-content .scrollable-container');
    if (!checkedInTab) {
      console.log('Checked-in tab not found - user may not be on dashboard page');
      return;
    }

    // Helper function to get floor color class
    function getFloorColorClass(floorNumber) {
      const colorMap = {
        1: 'card-topline-yellow',
        2: 'card-topline-gray', 
        3: 'card-topline-green',
        4: 'card-topline-blue',
        5: 'card-topline-red',
        6: 'card-topline-violet',
        7: 'card-topline-orange',
        8: 'card-topline-pink',
        9: 'card-topline-green2',
        10: 'card-topline-sky'
      };
      return colorMap[floorNumber] || '';
    }

    // Helper function to calculate card variables
    function calculateCardVariables(booking) {
      if (!booking.CHECK_IN_DATE || !booking.CHECK_OUT_DATE) {
        return null;
      }
      
      const checkInDate = new Date(booking.CHECK_IN_DATE);
      const checkOutDate = new Date(booking.CHECK_OUT_DATE);
      
      if (isNaN(checkInDate.getTime()) || isNaN(checkOutDate.getTime())) {
        return null;
      }
      
      checkInDate.setHours(0, 0, 0, 0);
      checkOutDate.setHours(0, 0, 0, 0);
      
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const totalDays = Math.max(1, Math.ceil((checkOutDate - checkInDate) / (1000 * 60 * 60 * 24)));
      const isTodayCheckInDate = checkInDate.toDateString() === today.toDateString();
      const daysStayed = isTodayCheckInDate ? 1 : Math.min(Math.ceil((today - checkInDate) / (1000 * 60 * 60 * 24)), totalDays);
      const daysRemaining = totalDays - daysStayed;
      const maxBars = booking.IS_GROUP == 1 ? 10 : 8;
      const visibleBars = Math.min(totalDays, maxBars);
      const visibleStayed = Math.min(daysStayed, visibleBars);
      const visibleRemaining = visibleBars - visibleStayed;
      const extraDays = Math.max(0, daysRemaining - visibleRemaining);
      const cardClass = getFloorColorClass(booking.ROOM_FLOOR);
      
      return {
        checkInDate,
        checkOutDate,
        totalDays,
        daysStayed,
        daysRemaining,
        visibleBars,
        visibleStayed,
        visibleRemaining,
        extraDays,
        cardClass
      };
    }

    // Calculate variables
    const variables = calculateCardVariables(bookingData);
    if (!variables) {
      console.error('Failed to calculate card variables');
      return;
    }

    // Format dates
    const formatDate = (date) => {
      return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
    };

    // Helper function to escape HTML
    const escapeHtml = (text) => {
      if (!text) return '';
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    };

    // Build booking card HTML
    const cardClass = variables.cardClass;
    const booking = bookingData;
    const isDirectReservation = booking.IS_DIRECT_RESERVATION == 1;
    const showToggle = !isDirectReservation;
    const bookingStatus = booking.BookingStatus || 'pending';
    const isCheckedIn = bookingStatus === 'check-In';
    
    // Map booking data to match dashboard format if needed
    const roomFloor = booking.ROOM_FLOOR || booking.room_floor || '';
    const roomNumber = booking.ROOM_NUMBER || booking.room_number || '';
    const roomType = booking.RoomType || booking.room_type || '';
    const customerName = booking.CustomerName || booking.customer_name || '';
    const checkInDate = booking.CHECK_IN_DATE || booking.check_in_date || '';
    const checkOutDate = booking.CHECK_OUT_DATE || booking.check_out_date || '';
    const roomId = booking.ROOM_ID || booking.room_id || '';
    const bedCount = booking.BED_COUNT || booking.bed_count || '';
    const totalCost = booking.TotalCost || booking.total_cost || 0;
    const customerType = booking.CUSTOMER_TYPE || booking.customer_type || '';
    const customerLevel = booking.CUSTOMER_LEVEL || booking.customer_level || '';
    const lateCheckout = booking.LATE_CHECKOUT || booking.late_checkout || 0;
    const checkInStatus = booking.CHECK_IN_STATUS || booking.check_in_status;
    const extended = booking.EXTENDED || booking.extended || 0;
    const transfer = booking.TRANSFER || booking.transfer || 0;
    const isGroup = booking.IS_GROUP || booking.is_group || 0;
    const remarks = booking.REMARKS || booking.remarks || '';
    const bookingChannel = booking.BOOKING_CHANNEL || booking.booking_channel || 'walk-in';
    const agencyPayer = booking.AGENCY_PAYER || booking.agency_payer || 'agency';
    
    const bookingId = booking.BookingID || booking.booking_id;
    let cardHTML = `<div class="card ${cardClass}" data-floor="${escapeHtml(String(roomFloor))}" data-checkin="${escapeHtml(String(checkInDate))}" data-checkout="${escapeHtml(String(checkOutDate))}" data-idno="${escapeHtml(String(roomId))}" data-room-number="${escapeHtml(String(roomNumber))}" data-booking-id="${bookingId}" data-late-checkout="${lateCheckout}" data-booking-status="${escapeHtml(bookingStatus)}" data-booking-channel="${escapeHtml(String(bookingChannel))}" data-agency-payer="${escapeHtml(String(agencyPayer))}" data-customer-type="${escapeHtml(String(customerType))}" data-customer-level="${escapeHtml(String(customerLevel))}">`;
    
    // Card header
    cardHTML += '<div class="card-head" style="text-align: center; display: flex; align-items: center; justify-content: space-between;">';
    if (showToggle) {
      cardHTML += `<label class="custom-switch input-in">
        <input type="checkbox" class="custom-toggle-checkin" data-idno="${bookingId}" data-late-checkout="${lateCheckout}" ${isCheckedIn ? 'checked' : ''}>
        <span class="custom-slider"></span>
      </label>`;
    }
    cardHTML += '<header style="flex-grow: 1; text-align: center;">';
    if (isDirectReservation) {
      cardHTML += `<span class="unfix-header" style="cursor: pointer;" onclick="showAvailableRoomsForDirectReservation('${bookingId}', '${escapeHtml(String(checkInDate))}', '${escapeHtml(String(checkOutDate))}', '${escapeHtml(customerName)}', '${escapeHtml(String(bedCount))}')">UNFIX</span>`;
    } else {
      cardHTML += `<span onclick="openRoomMenuModal('${bookingId}')" style="cursor: pointer; font-weight: bold;">${escapeHtml(roomNumber)}</span>`;
    }
    cardHTML += '</header>';
    if (isGroup == 1) {
      cardHTML += '<i class="material-icons" style="font-size: 20px; color: #555;">group</i>';
    }
    cardHTML += '</div>';

    // Card body
    cardHTML += '<div class="card-body">';
    if (isDirectReservation) {
      cardHTML += '<p style="color: #ff6b6b; font-weight: bold;"><i class="material-icons" style="font-size: 14px; vertical-align: middle;">warning</i> No Room Assigned</p>';
    }
    cardHTML += '<div class="d-flex align-items-center justify-content-between">';
    cardHTML += `<p class="mb-2" style="font-weight: normal;">${escapeHtml(customerName)}</p>`;
    if (transfer === 1) {
      cardHTML += '<span class="badge badge-success tr-button">T/R</span>';
    }
    cardHTML += '</div>';
    cardHTML += `<p>${escapeHtml(roomType)}</p>`;
    cardHTML += '<div class="d-flex align-items-center justify-content-between">';
    if (isDirectReservation) {
      cardHTML += `<p style="margin: 0;">${bedCount || 0} Bed${(bedCount && bedCount > 1) ? 's' : ''}</p>`;
    } else {
      cardHTML += `<p style="margin: 0;">${Number(totalCost).toLocaleString('en-US')}</p>`;
    }
    cardHTML += '<div>';
    if (lateCheckout === 1) {
      cardHTML += '<span class="badge badge-success">LCO</span>';
    }
    if (checkInStatus === 0) {
      cardHTML += '<span class="badge badge-success">LCI</span>';
    }
    if (extended === 1) {
      cardHTML += '<span class="badge badge-warning">EXT</span>';
    }
    cardHTML += '</div>';
    cardHTML += '</div>';

    // Dates
    cardHTML += '<hr class="section-divider">';
    cardHTML += '<div class="dates">';
    cardHTML += `<span>In: ${formatDate(variables.checkInDate)}</span>`;
    cardHTML += `<span>Out: ${formatDate(variables.checkOutDate)}</span>`;
    cardHTML += '</div>';

    // Progress bars
    cardHTML += '<div class="progress-bars-wrapper">';
    cardHTML += '<div class="progress-bars">';
    for (let i = 0; i < variables.visibleStayed; i++) {
      cardHTML += '<div class="bar orange">';
      if (i === 4 && variables.totalDays >= 5) {
        cardHTML += '<span style="color: white; font-size: 12px; display: block; text-align: center;">5</span>';
      }
      cardHTML += '</div>';
    }
    for (let i = 0; i < variables.visibleRemaining; i++) {
      cardHTML += '<div class="bar green"></div>';
    }
    cardHTML += '</div>';
    if (variables.extraDays > 0) {
      cardHTML += `<span class="extra-days">+${variables.extraDays}</span>`;
    }
    cardHTML += '</div>';

    // Remarks indicators
    cardHTML += '<div class="remarks-indicators-container">';
    const escapedRemarks = escapeHtml(remarks).replace(/"/g, '&quot;');
    cardHTML += `<div class="remarks-indicator remarks-special" data-type="S" title="SPECIAL" data-booking-id="${bookingId}" data-room-number="${escapeHtml(roomNumber)}" data-customer-name="${escapeHtml(customerName)}" data-remarks="${escapedRemarks}" onclick="openRemarksModalFromData(this)" style="cursor: pointer;"><span>S</span></div>`;
    cardHTML += `<div class="remarks-indicator remarks-complaint" data-type="C" title="COMPLAINT" data-booking-id="${bookingId}" onclick="openComplaintModal('${bookingId}')" style="cursor: pointer; position: relative; overflow: visible;"><span>C</span><span id="crComplaintCount_${bookingId}" class="cr-badge-count cr-badge-complaint" style="display:none;">0</span></div>`;
    cardHTML += `<div class="remarks-indicator remarks-request" data-type="R" title="REQUEST" data-booking-id="${bookingId}" onclick="openRequestModal('${bookingId}')" style="cursor: pointer; position: relative; overflow: visible;"><span>R</span><span id="crRequestCount_${bookingId}" class="cr-badge-count cr-badge-request" style="display:none;">0</span></div>`;
    cardHTML += `<div class="remarks-indicator remarks-memo" data-type="M" title="MEMO" data-booking-id="${bookingId}" data-room-number="${escapeHtml(roomNumber)}" data-customer-name="${escapeHtml(customerName)}" data-remarks="${escapedRemarks}" onclick="openRemarksModalFromData(this)" style="cursor: pointer;"><span>M</span></div>`;
    cardHTML += '</div>';

    cardHTML += '</div></div>';

    // Remove "no data" message if exists
    const noDataMessage = checkedInTab.querySelector('.no-data-message');
    if (noDataMessage) {
      noDataMessage.remove();
    }

    // Create card element
    const cardElement = document.createElement('div');
    cardElement.innerHTML = cardHTML;
    const card = cardElement.firstElementChild;

    // Add card to tab with animation
    card.style.opacity = '0';
    card.style.transform = 'scale(0.95)';
    checkedInTab.insertBefore(card, checkedInTab.firstChild);
    
    // Animate in
    setTimeout(() => {
      card.style.transition = 'opacity 0.3s ease-out, transform 0.3s ease-out';
      card.style.opacity = '1';
      card.style.transform = 'scale(1)';
    }, 10);

    // Switch to checked-in tab
    const checkedInTabButton = document.querySelector('.mdl-tabs__tab[data-target="checked-in-content"]');
    if (checkedInTabButton) {
      // Remove active from all tabs
      document.querySelectorAll('.mdl-tabs__tab').forEach(tab => tab.classList.remove('is-active'));
      document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active-tab'));
      
      // Activate checked-in tab
      checkedInTabButton.classList.add('is-active');
      document.getElementById('checked-in-content').classList.add('active-tab');
    }

    // Initialize event handlers for the new card
    setTimeout(() => {
      // Re-initialize check-in toggle
      const toggle = card.querySelector('.custom-toggle-checkin');
      if (toggle && typeof window !== 'undefined') {
        // The toggle event handler should be attached via event delegation in main_data.js
        // But we can trigger a custom event to ensure it's initialized
        if (typeof window.loadAllBookingCardComplaintCounts === 'function') {
          window.loadAllBookingCardComplaintCounts();
        }
      }
    }, 100);

    console.log('Booking card added to checked-in tab:', bookingId);
  } catch (error) {
    console.error('Error adding booking to checked-in tab:', error);
  }
};

