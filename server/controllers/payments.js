
const { instance } = require("../config/razorpay");
const Course = require("../models/Course");
const crypto = require("crypto");
const User = require("../models/User");
const mailSender = require("../utils/mailSender");
const mongoose = require("mongoose");

const {
  courseEnrollmentEmail,
} = require("../mail/templates/courseEnrollmentEmail");

const {
  paymentSuccessEmail,
} = require("../mail/templates/paymentSuccessEmail");

const CourseProgress = require("../models/CourseProgress");
const PaymentOrder = require("../models/PaymentOrder");

// Check whether payment configuration is available
const isPaymentConfigured = () => {
  return Boolean(
    instance &&
    process.env.RAZORPAY_KEY &&
    process.env.RAZORPAY_SECRET
  );
};

// Capture payment and initiate a Razorpay order
exports.capturePayment = async (req, res) => {
  if (!isPaymentConfigured()) {
    return res.status(503).json({
      success: false,
      message: "Payment service is not configured",
    });
  }

  try {
    const { courses } = req.body;
    const userId = req.user?.id;

    if (!Array.isArray(courses) || courses.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please provide course IDs",
      });
    }

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    let totalAmount = 0;

    for (const courseId of courses) {
      if (!mongoose.Types.ObjectId.isValid(courseId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid course ID",
        });
      }

      const course = await Course.findById(courseId);

      if (!course) {
        return res.status(404).json({
          success: false,
          message: "Could not find the course",
        });
      }

      const alreadyEnrolled = course.studentsEnroled.some(
        (studentId) => studentId.toString() === userId.toString()
      );

      if (alreadyEnrolled) {
        return res.status(400).json({
          success: false,
          message: "Student is already enrolled",
        });
      }

      if (!Number.isFinite(course.price) || course.price < 0) {
        return res.status(400).json({
          success: false,
          message: "Invalid course price",
        });
      }

      totalAmount += course.price;
    }

    const options = {
      amount: Math.round(totalAmount * 100),
      currency: "INR",
      receipt: `receipt_${Date.now()}`,
    };

    const paymentResponse = await instance.orders.create(options);

    await PaymentOrder.create({
      orderId: paymentResponse.id,
      userId,
      courses,
      amount: options.amount,
      currency: options.currency,
    });

    return res.status(200).json({
      success: true,
      data: paymentResponse,
      // The public key ID, which checkout needs to open. Never the secret.
      key: process.env.RAZORPAY_KEY,
    });
  } catch (error) {
    console.error("Payment order creation failed:", error.message);

    return res.status(500).json({
      success: false,
      message: "Could not initiate order",
    });
  }
};

const sameCourses = (a, b) => {
  const first = new Set(a.map(String));
  const second = new Set(b.map(String));
  return first.size === second.size && [...first].every((id) => second.has(id));
};

// Verify the payment with Razorpay, then enroll the student
exports.verifyPayment = async (req, res) => {
  if (!isPaymentConfigured()) {
    return res.status(503).json({
      success: false,
      message: "Payment service is not configured",
    });
  }

  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      courses,
    } = req.body;

    const userId = req.user?.id;

    if (
      !razorpay_order_id ||
      !razorpay_payment_id ||
      !razorpay_signature ||
      !Array.isArray(courses) ||
      courses.length === 0 ||
      !userId
    ) {
      return res.status(400).json({
        success: false,
        message: "Missing payment details",
      });
    }

    const body = `${razorpay_order_id}|${razorpay_payment_id}`;

    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_SECRET)
      .update(body)
      .digest();

    let receivedSignature;

    try {
      receivedSignature = Buffer.from(razorpay_signature, "hex");
    } catch {
      return res.status(400).json({
        success: false,
        message: "Invalid payment signature",
      });
    }

    if (
      receivedSignature.length !== expectedSignature.length ||
      !crypto.timingSafeEqual(expectedSignature, receivedSignature)
    ) {
      return res.status(400).json({
        success: false,
        message: "Payment verification failed",
      });
    }

    // The signature only proves that this payment belongs to this order.
    // Who placed the order, and for which courses, comes from our own record.
    const order = await PaymentOrder.findOne({
      orderId: razorpay_order_id,
      userId,
    });

    if (!order || !sameCourses(order.courses, courses)) {
      return res.status(400).json({
        success: false,
        message: "Payment does not match this order",
      });
    }

    let payment = await instance.payments.fetch(razorpay_payment_id);

    if (
      payment.order_id !== order.orderId ||
      Number(payment.amount) !== order.amount ||
      payment.currency !== order.currency
    ) {
      return res.status(400).json({
        success: false,
        message: "Payment does not match this order",
      });
    }

    // Razorpay refunds authorized payments that are never captured, so capture
    // before enrolling. If that fails (auto-capture may have got there first),
    // read the status again.
    if (payment.status === "authorized") {
      payment = await instance.payments
        .capture(razorpay_payment_id, order.amount, order.currency)
        .catch(() => instance.payments.fetch(razorpay_payment_id));
    }

    if (payment.status !== "captured") {
      return res.status(400).json({
        success: false,
        message: "Payment is not complete",
      });
    }

    await enrollStudents(order.courses, userId);

    return res.status(200).json({
      success: true,
      message: "Payment verified",
    });
  } catch (error) {
    // Razorpay's SDK rejects with { error: { description } }, not an Error
    console.error(
      "Payment verification failed:",
      error.message || error.error?.description
    );

    return res.status(500).json({
      success: false,
      message: "Could not verify payment",
    });
  }
};

// Send payment success email
exports.sendPaymentSuccessEmail = async (req, res) => {
  if (!isPaymentConfigured()) {
    return res.status(503).json({
      success: false,
      message: "Payment service is not configured",
    });
  }

  try {
    const { orderId, paymentId, amount } = req.body;
    const userId = req.user?.id;

    if (
      !orderId ||
      !paymentId ||
      amount == null ||
      !Number.isFinite(Number(amount)) ||
      !userId
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide all the details",
      });
    }

    const enrolledStudent = await User.findById(userId);

    if (!enrolledStudent) {
      return res.status(404).json({
        success: false,
        message: "Student not found",
      });
    }

    await mailSender(
      enrolledStudent.email,
      "Payment Received",
      paymentSuccessEmail(
        `${enrolledStudent.firstName} ${enrolledStudent.lastName}`,
        Number(amount) / 100,
        orderId,
        paymentId
      )
    );

    return res.status(200).json({
      success: true,
      message: "Payment email sent",
    });
  } catch (error) {
    console.error("Payment email failed:", error.message);

    return res.status(500).json({
      success: false,
      message: "Could not send payment email",
    });
  }
};

// Enroll student in courses after payment verification
const enrollStudents = async (courses, userId) => {
  if (!Array.isArray(courses) || !courses.length || !userId) {
    throw new Error("Please provide course IDs and user ID");
  }

  for (const courseId of courses) {
    if (!mongoose.Types.ObjectId.isValid(courseId)) {
      throw new Error("Invalid course ID");
    }

    const enrolledCourse = await Course.findById(courseId);

    if (!enrolledCourse) {
      throw new Error("Course not found");
    }

    const alreadyEnrolled = enrolledCourse.studentsEnroled.some(
      (studentId) => studentId.toString() === userId.toString()
    );

    if (alreadyEnrolled) {
      continue;
    }

    const courseProgress = await CourseProgress.findOneAndUpdate(
      { courseID: courseId, userId },
      { $setOnInsert: { completedVideos: [] } },
      { upsert: true, returnDocument: "after" }
    );

    await User.findByIdAndUpdate(userId, {
      $addToSet: {
        courses: courseId,
        courseProgress: courseProgress._id,
      },
    });

    // Last, so that if a step above fails, a retry does the whole course again.
    // If two requests race, only the one that adds the student sends the email.
    const { modifiedCount } = await Course.updateOne(
      { _id: courseId, studentsEnroled: { $ne: userId } },
      { $addToSet: { studentsEnroled: userId } }
    );

    if (!modifiedCount) {
      continue;
    }

    const enrolledStudent = await User.findById(userId);

    if (enrolledStudent) {
      try {
        await mailSender(
          enrolledStudent.email,
          `Successfully Enrolled into ${enrolledCourse.courseName}`,
          courseEnrollmentEmail(
            enrolledCourse.courseName,
            `${enrolledStudent.firstName} ${enrolledStudent.lastName}`
          )
        );
      } catch (emailError) {
        // Email failure should not undo a successful enrollment.
        console.error(
          "Enrollment email failed:",
          emailError.message
        );
      }
    }
  }
};
