const User = require("../models/User");

// 1. Suspend user account
exports.suspendAccount = async (req, res) => {
  try {
    const userId = req.user.id;

    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (user.accountStatus === "suspended") {
      return res.status(400).json({
        message: "Account is already suspended"
      });
    }

    user.accountStatus = "suspended";
    user.suspendedAt = new Date();

    await user.save();

    res.status(200).json({
      message: "Your account has been suspended successfully"
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};


// 2. Reactivate user account
exports.reactivateAccount = async (req, res) => {
  try {
    const userId = req.user.id;

    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (user.accountStatus !== "suspended") {
      return res.status(400).json({
        message: "Account is not suspended"
      });
    }

    user.accountStatus = "active";
    user.suspendedAt = null;

    await user.save();

    res.status(200).json({
      message: "Your account has been reactivated successfully"
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};


// 3. Request account deletion
exports.deleteAccount = async (req, res) => {
  try {
    const userId = req.user.id;

    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    user.accountStatus = "deletion_pending";
    user.deletionRequestedAt = new Date();
    user.deletionScheduledAt = new Date(
      Date.now() + 30 * 24 * 60 * 60 * 1000
    );

    await user.save();

    res.status(200).json({
      message: "Account deletion requested. Your account will be permanently deleted after 30 days."
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};


// 4. Confirm account deletion immediately
exports.confirmAccountDeletion = async (req, res) => {
  try {
    const userId = req.user.id;

    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (user.accountStatus !== "deletion_pending") {
      return res.status(400).json({
        message: "No pending deletion request found"
      });
    }

    await User.findByIdAndDelete(userId);

    res.status(200).json({
      message: "Your account has been permanently deleted"
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};