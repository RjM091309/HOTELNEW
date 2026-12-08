const { queryDatabasePromise, pool } = require('../config/database');

// A receipt (Payment > Receipt) is two rows, as resto-sanwol keeps money apart from the paper:
//   payments        - the money: PAYMENT_TYPE = 'receipt', BOOKING_ID NULL, PROPERTY_ID, AMOUNT_PAID, PAYMENT_METHOD,
//                     PAYMENT_DATE, REMARKS (the purpose), ENCODED_BY. Every peso received is in this one table.
//   payment_receipt - what is printed on the receipt: PAYMENT_ID (-> payments.IDNo), RECEIPT_NO, ROOM_NO, RECEIVED_FROM,
//                     RECEIVED_BY, PAYMENT_METHOD_OTHER, SIGNATURE.
// A receipt's id (in the page and its links) is its payments.IDNo. The column names the Receipt page and the printed
// receipt use are kept as aliases.
const RECEIPT_FIELDS = `
  p.IDNo,
  pr.RECEIPT_NO,
  pr.ROOM_NO,
  p.PAYMENT_DATE AS RECEIPT_DATE,
  pr.RECEIVED_FROM,
  p.AMOUNT_PAID,
  p.PAYMENT_METHOD,
  pr.PAYMENT_METHOD_OTHER,
  p.REMARKS AS PURPOSE,
  pr.RECEIVED_BY,
  p.ENCODED_BY,
  p.PAYMENT_DATE AS ENCODED_DT,
  p.PROPERTY_ID`;
const FROM_RECEIPTS = `payments p JOIN payment_receipt pr ON pr.PAYMENT_ID = p.IDNo`;
const IS_RECEIPT = "p.PAYMENT_TYPE = 'receipt'";

class PaymentReceiptModel {
  static async getAll(propertyId) {
    return await queryDatabasePromise(
      `SELECT ${RECEIPT_FIELDS},
        u.FULLNAME AS ENCODED_BY_NAME
      FROM ${FROM_RECEIPTS}
      LEFT JOIN user_info u ON u.IDNo = p.ENCODED_BY
      WHERE ${IS_RECEIPT} AND p.PROPERTY_ID = ?
      ORDER BY p.PAYMENT_DATE DESC, p.IDNo DESC`,
      [propertyId]
    );
  }

  static async getById(id, propertyId) {
    const rows = await queryDatabasePromise(
      `SELECT ${RECEIPT_FIELDS}, pr.SIGNATURE
       FROM ${FROM_RECEIPTS}
       WHERE p.IDNo = ? AND ${IS_RECEIPT} AND p.PROPERTY_ID = ?`,
      [id, propertyId]
    );
    return rows[0] || null;
  }

  // the money and its receipt are one transaction: never a payment without its receipt, or the other way round
  static async create(data) {
    const conn = await pool.promise().getConnection();
    try {
      await conn.beginTransaction();
      const [paid] = await conn.query(
        `INSERT INTO payments (BOOKING_ID, PAYMENT_TYPE, PAYMENT_DATE, AMOUNT_PAID, PAYMENT_METHOD, REMARKS, ENCODED_BY, PROPERTY_ID)
         VALUES (NULL, 'receipt', ?, ?, ?, ?, ?, ?)`,
        [data.RECEIPT_DATE, data.AMOUNT_PAID, data.PAYMENT_METHOD, data.PURPOSE, data.ENCODED_BY, data.PROPERTY_ID]
      );
      await conn.query(
        `INSERT INTO payment_receipt (PAYMENT_ID, RECEIPT_NO, ROOM_NO, RECEIVED_FROM, RECEIVED_BY, PAYMENT_METHOD_OTHER, SIGNATURE)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [paid.insertId, data.RECEIPT_NO, data.ROOM_NO, data.RECEIVED_FROM, data.RECEIVED_BY, data.PAYMENT_METHOD_OTHER, data.SIGNATURE || null]
      );
      await conn.commit();
      return { id: paid.insertId, ...data };
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }

  static async updateReceiptNo(id, receiptNo) {
    return await queryDatabasePromise(
      `UPDATE payment_receipt SET RECEIPT_NO = ? WHERE PAYMENT_ID = ?`,
      [receiptNo, id]
    );
  }

  // one statement updates both rows
  static async update(data) {
    const query = `
      UPDATE ${FROM_RECEIPTS}
      SET pr.RECEIPT_NO = ?,
          pr.ROOM_NO = ?,
          p.PAYMENT_DATE = ?,
          pr.RECEIVED_FROM = ?,
          p.AMOUNT_PAID = ?,
          p.PAYMENT_METHOD = ?,
          pr.PAYMENT_METHOD_OTHER = ?,
          p.REMARKS = ?,
          pr.RECEIVED_BY = ?,
          pr.SIGNATURE = ?
      WHERE p.IDNo = ? AND ${IS_RECEIPT} AND p.PROPERTY_ID = ?
    `;
    return await queryDatabasePromise(query, [
      data.RECEIPT_NO,
      data.ROOM_NO,
      data.RECEIPT_DATE,
      data.RECEIVED_FROM,
      data.AMOUNT_PAID,
      data.PAYMENT_METHOD,
      data.PAYMENT_METHOD_OTHER,
      data.PURPOSE,
      data.RECEIVED_BY,
      data.SIGNATURE || null,
      data.IDNo,
      data.PROPERTY_ID
    ]);
  }

  // payments has no ACTIVE flag: a deleted receipt is removed (its money row and its receipt row together), as a deleted
  // booking payment is
  static async delete(id, editedBy, propertyId) {
    return await queryDatabasePromise(
      `DELETE p, pr
       FROM payments p LEFT JOIN payment_receipt pr ON pr.PAYMENT_ID = p.IDNo
       WHERE p.IDNo = ? AND ${IS_RECEIPT} AND p.PROPERTY_ID = ?`,
      [id, propertyId]
    );
  }

  static async searchBookedGuests(searchQuery = '', propertyId) {
    const term = String(searchQuery || '').trim();
    const params = [propertyId];
    let searchCondition = '';

    if (term) {
      searchCondition = `
        AND (
          c.NAME LIKE ?
          OR r.ROOM_NUMBER LIKE ?
          OR b.CONFIRMATION_NUMBER LIKE ?
        )`;
      const pattern = `%${term}%`;
      params.push(pattern, pattern, pattern);
    }

    const query = `
      SELECT
        b.IDNo AS BOOKING_ID,
        c.NAME AS GUEST_NAME,
        r.ROOM_NUMBER,
        b.CONFIRMATION_NUMBER,
        b.CHECK_IN_DATE,
        b.CHECK_OUT_DATE
      FROM booking b
      INNER JOIN customer c ON c.IDNo = b.CUSTOMER_ID
      LEFT JOIN room r ON r.IDNo = b.ROOM_ID
      WHERE b.ACTIVE = 1
        AND b.PROPERTY_ID = ?
        AND b.BOOKING_STATUS NOT IN ('cancelled', 'void', 'no-show')
        ${searchCondition}
      ORDER BY b.CHECK_IN_DATE DESC, c.NAME ASC
      LIMIT 100
    `;

    return await queryDatabasePromise(query, params);
  }
}

module.exports = PaymentReceiptModel;
