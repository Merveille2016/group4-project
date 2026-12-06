const express = require("express");
const router = express.Router();

const {
  suspendAccount,
  reactivateAccount,
  deleteAccount,
  confirmAccountDeletion
} = require("./accountController");

const authMiddleware = require("../middleware/authMiddleware");

router.put("/suspend", authMiddleware, suspendAccount);

router.put("/reactivate", authMiddleware, reactivateAccount);

router.delete("/delete", authMiddleware, deleteAccount);

router.delete("/confirm-deletion", authMiddleware, confirmAccountDeletion);

module.exports = router;