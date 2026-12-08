function refreshAfterCancelBooking() {
    if (typeof refreshCalendarBookings === 'function') {
        refreshCalendarBookings();
    } else if (typeof loadCalendarData === 'function') {
        loadCalendarData();
    } else if ($.fn.DataTable && $.fn.DataTable.isDataTable('#booking_tbl')) {
        $('#booking_tbl').DataTable().ajax.reload();
    }
}

function hideCancelAndRoomModals() {
    const cancelEl = document.getElementById('modal-cancel-booking');
    if (cancelEl && window.bootstrap && bootstrap.Modal) {
        const cancelInst = bootstrap.Modal.getInstance(cancelEl);
        if (cancelInst) {
            cancelInst.hide();
        }
    }

    document.querySelectorAll('[id^="dynamicRoomModal_"]').forEach((roomModal) => {
        if (window.bootstrap && bootstrap.Modal) {
            const roomInst = bootstrap.Modal.getInstance(roomModal);
            if (roomInst) {
                roomInst.hide();
            }
        }
    });
}

function cleanupCancelModalUi() {
    const cancelEl = document.getElementById('modal-cancel-booking');

    if (typeof window.resetSharedCancelModal === 'function') {
        window.resetSharedCancelModal(cancelEl);
    } else if (cancelEl && window.bootstrap && bootstrap.Modal) {
        const inst = bootstrap.Modal.getInstance(cancelEl);
        if (inst) inst.dispose();
    }

    if (typeof window.cleanupAfterNestedModalClose === 'function') {
        window.cleanupAfterNestedModalClose();
    } else if (typeof window.cleanupModalOverlays === 'function') {
        window.cleanupModalOverlays();
    }

    document.querySelectorAll('.swal2-container').forEach((container) => {
        if (!container.classList.contains('swal2-shown')) {
            container.remove();
        }
    });
}

// Live check of the two amounts while staff type, with the same limits the server uses (BookingModel.cancelBooking): a red
// line under the wrong box and Confirm off until it is right. Before, a wrong amount was only found at Confirm, a fee above
// the limit was silently cut, and the refund box locked at 0 looked like any other box.
function cancelMoney(n) {
    return '₱' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function cancelAmountOf(selector) {
    const text = String($(selector).val() == null ? '' : $(selector).val()).replace(/,/g, '').trim();
    return text === '' ? NaN : Number(text);
}

function checkCancelAmounts() {
    const refund = cancelAmountOf('#manualRefund');
    const fee = cancelAmountOf('#manualCancellationFee');
    const $refund = $('#manualRefund');
    let refundError = '';
    let feeError = '';

    if (!(refund >= 0)) refundError = 'Enter 0 or more.';
    if (!(fee >= 0)) feeError = 'Enter 0 or more.';

    if ($refund.data('one-bill') === true) {
        // a room of a one-bill group: the fee is the part of the room's price that stays on the group's bill
        const maxRefund = parseFloat($refund.attr('max')) || 0;
        const minRefund = parseFloat($refund.data('min-refund')) || 0;
        const maxFee = parseFloat($('#manualCancellationFee').attr('max')) || 0;
        if (!refundError && refund > maxRefund + 0.01) {
            refundError = maxRefund > 0 ? 'At most ' + cancelMoney(maxRefund) + '.' : 'Nothing to refund: it stays 0.00.';
        } else if (!refundError && refund < minRefund - 1) {
            refundError = 'At least ' + cancelMoney(minRefund) + ' (paid above the new bill). To keep it, enter it as a fee.';
        }
        if (!feeError && fee > maxFee + 0.01) feeError = 'At most ' + cancelMoney(maxFee) + ' (this room’s price).';
    } else {
        const paid = parseFloat($refund.data('paid-amount')) || 0;
        const total = parseFloat($refund.data('total-amount')) || 0;
        if (paid < 0.01) {
            if (!refundError && refund > 0.01) refundError = 'Nothing was paid, so the refund stays 0.00.';
            if (!feeError && total > 0 && fee > total + 0.01) feeError = 'At most ' + cancelMoney(total) + ' (the booking’s total).';
        } else {
            if (!refundError && refund > paid + 0.01) refundError = 'At most ' + cancelMoney(paid) + ' (what was paid).';
            if (!feeError && fee > paid + 0.01) feeError = 'At most ' + cancelMoney(paid) + ' (what was paid).';
            if (!refundError && !feeError && Math.abs(refund + fee - paid) > 0.01) {
                feeError = 'Refund + fee must add up to ' + cancelMoney(paid) + ' (what was paid). Now ' + cancelMoney(refund + fee) + '.';
            }
        }
    }

    $('#manualRefund').toggleClass('is-invalid', !!refundError);
    $('#manualCancellationFee').toggleClass('is-invalid', !!feeError);
    $('#refundError').text(refundError).toggle(!!refundError);
    $('#feeError').text(feeError).toggle(!!feeError);
    const ok = !refundError && !feeError;
    $('#confirmCancelBtn').prop('disabled', !ok);
    return ok;
}
window.checkCancelAmounts = checkCancelAmounts;

function clearCancelAmountErrors() {
    $('#manualRefund, #manualCancellationFee').removeClass('is-invalid');
    $('#refundError, #feeError').text('').hide();
}

// Delegated, so the pages' own .off('input change') on the two boxes does not remove it; it runs after their handlers
// (which fill the other box / cap a value), so it checks what is finally in the boxes.
$(document).off('input.cancelCheck change.cancelCheck').on('input.cancelCheck change.cancelCheck', '#manualRefund, #manualCancellationFee', checkCancelAmounts);
$(document).off('show.bs.modal.cancelCheck').on('show.bs.modal.cancelCheck', '#modal-cancel-booking', clearCancelAmountErrors);

function confirmCancelBooking() {
    if (!checkCancelAmounts()) return;   // the red lines under the boxes say what is wrong
    const bookingId = $('#cancelBookingId').val();
    const reason = $('#cancelReason').val();
    const refundInput = $('#manualRefund').val();
    const feeInput = $('#manualCancellationFee').val();
    const manualRefund = parseFloat(refundInput);
    const manualCancellationFee = parseFloat(feeInput);
    const maxRefundText = $('#cancelMaxRefund').text().replace(/[₱,]/g, '');
    const maxRefund = parseFloat(maxRefundText) || 0;
    const paidAmount = maxRefund;
    const totalAmount = parseFloat($('#manualRefund').data('total-amount')) || 0;

    if (!bookingId) {
        Swal.fire('Error', 'Missing booking reference.', 'error');
        return;
    }

    if (!Number.isFinite(manualRefund) || manualRefund < 0) {
        Swal.fire('Invalid Amount', 'Please enter a valid refund amount (0 or higher).', 'warning');
        return;
    }

    if (!Number.isFinite(manualCancellationFee) || manualCancellationFee < 0) {
        Swal.fire('Invalid Amount', 'Please enter a valid cancellation fee (0 or higher).', 'warning');
        return;
    }

    const maxRefundable = parseFloat($('#manualRefund').attr('max')) || maxRefund;
    const maxCancellationFee = maxRefund === 0
        ? totalAmount
        : (parseFloat($('#manualCancellationFee').attr('max')) || paidAmount);

    if (manualRefund > maxRefundable) {
        Swal.fire('Invalid Amount', `Refund amount cannot exceed ₱${maxRefundable.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`, 'warning');
        return;
    }

    if (manualCancellationFee > maxCancellationFee) {
        Swal.fire('Invalid Amount', `Cancellation fee cannot exceed ₱${maxCancellationFee.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`, 'warning');
        return;
    }

    const sum = manualRefund + manualCancellationFee;
    const difference = Math.abs(sum - paidAmount);

    if (maxRefund === 0) {
        if (manualRefund !== 0) {
            Swal.fire('Invalid Amount', 'Refund amount must be 0 when no payment was made.', 'warning');
            return;
        }
        if (manualCancellationFee > totalAmount) {
            Swal.fire('Invalid Amount', `Cancellation fee cannot exceed Total Amount (₱${totalAmount.toFixed(2)}).`, 'warning');
            return;
        }
    } else if ($('#manualRefund').data('one-bill') !== true && difference > 0.01) {
        // (one-bill group: the money that is not refunded stays on the group's bill)
        Swal.fire('Invalid Amounts', `Refund amount (₱${manualRefund.toFixed(2)}) + Cancellation Fee (₱${manualCancellationFee.toFixed(2)}) must equal Paid Amount (₱${paidAmount.toFixed(2)}).`, 'warning');
        return;
    }

    const $confirmBtn = $('#confirmCancelBtn');
    $confirmBtn.prop('disabled', true);

    $.ajax({
        url: '/booking/cancel',
        type: 'POST',
        data: {
            bookingId,
            reason,
            manualRefund,
            manualCancellationFee
        },
        success: function (res) {
            $confirmBtn.prop('disabled', false);

            if (res.success) {
                hideCancelAndRoomModals();
                refreshAfterCancelBooking();

                setTimeout(() => {
                    cleanupCancelModalUi();
                }, 300);

                Swal.fire('Cancelled!', res.message, 'success').then(() => {
                    refreshAfterCancelBooking();
                    cleanupCancelModalUi();
                });
            } else {
                Swal.fire('Error', res.message, 'error');
            }
        },
        error: function (xhr) {
            $confirmBtn.prop('disabled', false);
            Swal.fire('Error', (xhr && xhr.responseJSON && xhr.responseJSON.message) || 'Something went wrong.', 'error');
        }
    });
}

function bindCancelModalCleanup() {
    const cancelEl = document.getElementById('modal-cancel-booking');
    if (!cancelEl || cancelEl.dataset.cancelCleanupBound === '1') return;
    cancelEl.dataset.cancelCleanupBound = '1';

    cancelEl.addEventListener('hidden.bs.modal', function () {
        $('#manualRefund').val('');
        $('#manualRefund').prop('readonly', false);
        $('#manualCancellationFee').val('');
        $('#cancelReason').val('');
        $('#noPaymentNote').hide();
        $('#confirmCancelBtn').prop('disabled', false);
        clearCancelAmountErrors();
        cleanupCancelModalUi();
    });
}

$(document).ready(function () {
    $('#confirmCancelBtn').off('click.cancelBooking').on('click.cancelBooking', confirmCancelBooking);
    bindCancelModalCleanup();
});

if (document.readyState !== 'loading') {
    bindCancelModalCleanup();
} else {
    document.addEventListener('DOMContentLoaded', bindCancelModalCleanup);
}
