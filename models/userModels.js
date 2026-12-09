// ========================================
// USER INFO MODEL
// ========================================

const { queryDatabasePromise } = require('../config/database');
const bcrypt = require('bcryptjs');

class UserModel {
  
  // Get all active users
  static async getAllUsers() {
    const query = `
      SELECT 
        IDno,
        FULLNAME, 
        USERNAME, 
        PERMISSIONS,
        ROOM_ID,
        ENCODED_BY,
        ENCODED_DT,
        ACTIVE
      FROM user_info 
      WHERE ACTIVE = 1
      ORDER BY FULLNAME`;
    return await queryDatabasePromise(query);
  }

  // The properties an account may open (ids), from user_info.PROPERTY_ID ("1,2"). Admin is not stored: it has every property.
  static async getPropertyIds(userId) {
    const [own] = await queryDatabasePromise('SELECT PROPERTY_ID FROM user_info WHERE IDno = ?', [userId]);
    return String((own && own.PROPERTY_ID) || '').split(',').map((x) => parseInt(x, 10)).filter((x) => Number.isInteger(x) && x > 0);
  }

  static async setPropertyIds(userId, ids) {
    const clean = [...new Set((Array.isArray(ids) ? ids : []).map((x) => parseInt(x, 10)).filter((x) => Number.isInteger(x) && x > 0))].sort((a, b) => a - b);
    await queryDatabasePromise('UPDATE user_info SET PROPERTY_ID = ? WHERE IDno = ?', [clean.length ? clean.join(',') : null, userId]);
    require('../middleware/m_auth').forgetUserProperties(userId);
    return clean;
  }

  // Get user by ID
  static async getUserById(id) {
    const query = `
      SELECT
        IDno,
        FULLNAME,
        USERNAME,
        PERMISSIONS,
        ROOM_ID,
        PROFILE_PHOTO,
        ENCODED_BY,
        ENCODED_DT,
        ACTIVE
      FROM user_info
      WHERE IDno = ? AND ACTIVE = 1`;
    const results = await queryDatabasePromise(query, [id]);
    return results[0] || null;
  }

  // Self-service profile: rename only (username/role/room untouched)
  static async updateOwnFullname(userId, fullname) {
    const query = `UPDATE user_info SET FULLNAME = ? WHERE IDno = ? AND ACTIVE = 1`;
    return await queryDatabasePromise(query, [fullname, userId]);
  }

  // Self-service password change - returns the stored hash so the caller can
  // verify the current password before allowing the change.
  static async getPasswordHash(userId) {
    const query = `SELECT PASSWORD FROM user_info WHERE IDno = ? AND ACTIVE = 1`;
    const results = await queryDatabasePromise(query, [userId]);
    return results[0]?.PASSWORD || null;
  }

  static async updateOwnPassword(userId, newPasswordPlain) {
    const hashedPassword = await bcrypt.hash(newPasswordPlain, 10);
    const query = `UPDATE user_info SET PASSWORD = ? WHERE IDno = ? AND ACTIVE = 1`;
    return await queryDatabasePromise(query, [hashedPassword, userId]);
  }

  // Self-service avatar - photoFilename is just the stored filename (e.g.
  // "12-1700000000000.webp"), relative to public/uploads/avatars/.
  static async updateOwnPhoto(userId, photoFilename) {
    const query = `UPDATE user_info SET PROFILE_PHOTO = ? WHERE IDno = ? AND ACTIVE = 1`;
    return await queryDatabasePromise(query, [photoFilename, userId]);
  }

  // Create new user
  static async createUser(userData) {
    const { fullname, username, password, role, roomId, encodedBy } = userData;
    const dateNow = new Date();

    // Hash the password using bcrypt
    const hashedPassword = await bcrypt.hash(password, 10);

    const query = `
      INSERT INTO user_info (FULLNAME, USERNAME, PASSWORD, PERMISSIONS, ROOM_ID, ENCODED_BY, ENCODED_DT, ACTIVE)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `;

    const values = [
      fullname, 
      username, 
      hashedPassword, 
      role,
      (String(role) === '9' ? (roomId || null) : null), 
      encodedBy, 
      dateNow
    ];

    const result = await queryDatabasePromise(query, values);
    return { id: result.insertId, ...userData };
  }

  // Update user
  static async updateUser(userData) {
    const { userId, fullname, username, password, role, roomId, editedBy } = userData;
    const dateNow = new Date();

    let query;
    let values;

    if (password) {
      // Hash the password if provided
      const hashedPassword = await bcrypt.hash(password, 10);
      query = `
        UPDATE user_info
        SET FULLNAME = ?, USERNAME = ?, PASSWORD = ?, PERMISSIONS = ?, ROOM_ID = ?
        WHERE IDno = ?
      `;
      values = [fullname, username, hashedPassword, role, (String(role) === '9' ? (roomId || null) : null), userId];
    } else {
      query = `
        UPDATE user_info
        SET FULLNAME = ?, USERNAME = ?, PERMISSIONS = ?, ROOM_ID = ?
        WHERE IDno = ?
      `;
      values = [fullname, username, role, (String(role) === '9' ? (roomId || null) : null), userId];
    }

    return await queryDatabasePromise(query, values);
  }

  // Delete user (soft delete)
  static async deleteUser(id, editedBy) {
    const query = 'UPDATE user_info SET ACTIVE = 0 WHERE IDno = ?';
    return await queryDatabasePromise(query, [id]);
  }

  // Check username availability
  static async checkUsernameAvailability(username) {
    const query = 'SELECT COUNT(*) AS count FROM user_info WHERE USERNAME = ?';
    const result = await queryDatabasePromise(query, [username]);
    return result[0].count === 0; // Return true if username is available (count = 0)
  }

}

module.exports = UserModel;
