/* Paid above the bill after an edit (a lower rate, fewer extras...): before Edit Booking / Edit Group saves, the staff picks
   what happens to the extra money - refund it (by cash, bank transfer, card...), keep it as the guest's credit, or not save.
   After the save the refund is recorded by the server (POST /booking/overpay-refund), which never gives back more than was
   really paid above the new bill. Nothing already recorded is changed. */
(function () {
  if (window.OverpayRefund) return;
  const peso = (n) => '₱' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const METHODS = { cash: 'Cash', bank_transfer: 'Bank Transfer', credit_card: 'Credit Card', korean_bank: 'Korean Bank' };

  // total / paid of the form. Resolves null = do not save; { action: 'none' } = nothing paid above the bill;
  // { action: 'credit' }; { action: 'refund', amount, method }
  function ask(total, paid) {
    const over = Math.round((Number(paid) - Number(total)) * 100) / 100;
    if (!(over >= 0.01)) return Promise.resolve({ action: 'none' });
    const options = Object.keys(METHODS).map((k) => `<option value="${k}">${METHODS[k]}</option>`).join('');
    return Swal.fire({
      icon: 'warning',
      title: `Paid ${peso(over)} above the bill`,
      html: `<div style="text-align:left;font-size:14px;line-height:1.6;">
          New total: <b>${peso(total)}</b> &middot; Paid: <b>${peso(paid)}</b><br>
          What happens to the <b>${peso(over)}</b>?</div>
        <div style="text-align:left;margin-top:12px;font-size:13px;">
          <label for="overpayMethod" style="display:block;margin-bottom:4px;">If refunded, given back by:</label>
          <select id="overpayMethod" class="swal2-select" style="display:block;width:100%;margin:0;">${options}</select></div>`,
      showDenyButton: true,
      showCancelButton: true,
      confirmButtonText: `Refund ${peso(over)}`,
      denyButtonText: 'Keep as credit',
      cancelButtonText: "Don't save",
      reverseButtons: false,
      heightAuto: false,
      preConfirm: () => ({ method: (document.getElementById('overpayMethod') || {}).value || 'cash' })
    }).then((r) => {
      if (r.isConfirmed) return { action: 'refund', amount: over, method: (r.value && r.value.method) || 'cash' };
      if (r.isDenied) return { action: 'credit' };
      return null;
    });
  }

  // after the save: record the refund (a credit needs nothing - the money simply stays paid). Never rejects.
  function settle(bookingId, choice) {
    if (!choice || choice.action !== 'refund') return Promise.resolve();
    return fetch('/booking/overpay-refund', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId, amount: choice.amount, method: choice.method })
    })
      .then((r) => r.json().catch(() => ({})))
      .then((res) => {
        if (!res.success) {
          return Swal.fire({ icon: 'warning', title: 'Saved, but the refund was not recorded', text: res.message || 'Record it in the Payment window.', heightAuto: false });
        }
        return null;
      })
      .catch(() => Swal.fire({ icon: 'warning', title: 'Saved, but the refund was not recorded', text: 'Record it in the Payment window.', heightAuto: false }));
  }

  window.OverpayRefund = { ask, settle };
})();
